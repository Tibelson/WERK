import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, makeUser, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import { LocalEncryptedStore } from '../../../platform/providers/local-store.ts';
import * as identity from '../../../modules/identity/index.ts';

/**
 * ID upload (multipart, as the contract says), encrypted storage, and the
 * admin's signed expiring link; plus `can_rate` and `poster` on synced jobs.
 */
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('fake-jpeg-body')]);

describe('ID verification upload and admin image link', () => {
  let app: Express;
  let providers: ReturnType<typeof createFakeProviders>;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    providers = createFakeProviders();
    app = createApp(providers);
  });
  afterAll(closePool);

  async function as(role: 'worker' | 'poster' | 'admin') {
    const u = await withTransaction((tx) => makeUser(tx, { role }));
    const { access_token } = await identity.issueTokens(u.id, role);
    return { id: u.id, auth: { Authorization: `Bearer ${access_token as string}` } };
  }

  const upload = (auth: Record<string, string>, fields: Record<string, string>, image: Buffer | null = JPEG) => {
    const r = request(app).post('/v1/verifications').set(auth);
    for (const [k, v] of Object.entries(fields)) r.field(k, v);
    if (image) r.attach('image', image, { filename: 'id.jpg', contentType: 'image/jpeg' });
    return r;
  };

  it('accepts a multipart upload, stores the image, and lets an admin view it through a signed link', async () => {
    const worker = await as('worker');
    const admin = await as('admin');

    const res = await upload(worker.auth, { id_type: 'ghana_card', id_number: 'GHA-123456789-0', consent: 'true' });
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ id_type: 'ghana_card', status: 'pending', has_image: true });
    // The raw number is never stored.
    const row = await getPool().query('SELECT id_number_hash, image_key FROM verifications');
    expect(row.rows[0].id_number_hash).not.toContain('123456789');
    expect(providers.files.objects.get(row.rows[0].image_key)?.bytes.equals(JPEG)).toBe(true);
    const me = await request(app).get('/v1/me').set(worker.auth);
    expect(me.body.verification_tier).toBe('id_submitted');

    const link = await request(app).get(`/v1/admin/verifications/${res.body.id}/image`).set(admin.auth);
    expect(link.status).toBe(200);
    const path = new URL(link.body.url).pathname;
    const img = await request(app).get(path).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(img.status).toBe(200);
    expect(img.headers['cache-control']).toContain('no-store');
    expect((img.body as Buffer).equals(JPEG)).toBe(true);

    const audit = await getPool().query(`SELECT count(*)::int AS n FROM audit_log WHERE action = 'verification.image_viewed'`);
    expect(audit.rows[0].n).toBe(1);

    // Workers cannot get a link; a forged link is not found.
    expect((await request(app).get(`/v1/admin/verifications/${res.body.id}/image`).set(worker.auth)).status).toBe(403);
    expect((await request(app).get('/v1/files/not-a-token')).status).toBe(404);
  });

  it('refuses no consent, a non-JPEG, a missing image and an oversized one', async () => {
    const worker = await as('worker');
    const fields = { id_type: 'ghana_card', id_number: 'GHA-1', consent: 'true' };

    const noConsent = await upload(worker.auth, { ...fields, consent: 'false' });
    expect(noConsent.status).toBe(400);
    expect(noConsent.body.error.code).toBe('CONSENT_REQUIRED');

    const png = await upload(worker.auth, fields, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]));
    expect(png.body.error.code).toBe('VALIDATION_FAILED');

    const none = await upload(worker.auth, fields, null);
    expect(none.body.error.code).toBe('VALIDATION_FAILED');

    const big = await upload(worker.auth, fields, Buffer.concat([JPEG, Buffer.alloc(3 * 1024 * 1024)]));
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('IMAGE_TOO_LARGE');

    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM verifications');
    expect(rows[0].n).toBe(0);
  });

  it('can_rate turns false once this user has rated, and synced jobs carry the poster', async () => {
    const poster = await as('poster');
    const worker = await as('worker');
    const job = await withTransaction((tx) => makeJob(tx, { posterId: poster.id }));

    const pulled = await request(app).get('/v1/sync/changes').set(worker.auth);
    expect(pulled.body.jobs[0].poster.id).toBe(poster.id);

    const applied = await request(app)
      .post(`/v1/jobs/${job.id}/applications`)
      .set(worker.auth)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({});
    const ag = await request(app)
      .post(`/v1/applications/${applied.body.id}/accept`)
      .set(poster.auth)
      .set('Idempotency-Key', crypto.randomUUID());
    for (const who of [worker, poster]) {
      await request(app)
        .post(`/v1/agreements/${ag.body.id}/complete`)
        .set(who.auth)
        .set('Idempotency-Key', crypto.randomUUID());
    }

    const before = await request(app).get(`/v1/agreements/${ag.body.id}`).set(worker.auth);
    expect(before.body.can_rate).toBe(true);
    await request(app)
      .post(`/v1/agreements/${ag.body.id}/ratings`)
      .set(worker.auth)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ stars: 5 });
    const after = await request(app).get(`/v1/agreements/${ag.body.id}`).set(worker.auth);
    expect(after.body.can_rate).toBe(false);
    // The other side has not rated yet.
    const posterView = await request(app).get(`/v1/agreements/${ag.body.id}`).set(poster.auth);
    expect(posterView.body.can_rate).toBe(true);
  });
});

describe('LocalEncryptedStore', () => {
  it('round-trips, and the file on disk does not contain the plaintext', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'werk-store-'));
    try {
      const store = new LocalEncryptedStore({ dir, secret: 'test-secret-0123456789' });
      const secret = Buffer.from('GHANA CARD GHA-123456789-0');
      await store.put('verifications/abc', secret, 'image/jpeg');
      const onDisk = await readFile(join(dir, 'verifications/abc'));
      expect(onDisk.includes(secret)).toBe(false);
      expect((await store.get('verifications/abc'))?.bytes.equals(secret)).toBe(true);
      expect(await store.get('verifications/missing')).toBeNull();
      await expect(store.put('../escape', secret, 'x')).rejects.toThrow();
      // A different key cannot read it.
      const other = new LocalEncryptedStore({ dir, secret: 'another-secret-0123456' });
      await expect(other.get('verifications/abc')).rejects.toThrow();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
