import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../../../app.ts';
import { up } from '../../../platform/db/migrate.ts';
import { closePool, getPool } from '../../../platform/db/pool.ts';
import { truncateAll, makeUser, makeJob, withTransaction } from '../../../test/db.ts';
import { createFakeProviders } from '../../../platform/providers/fakes.ts';
import * as identity from '../../../modules/identity/index.ts';

/**
 * Scripted USSD sessions against real PostgreSQL (rules/ussd-sms.md): each
 * test posts the growing `text` path exactly as Africa's Talking does and
 * asserts both the screen and the database effect.
 */
describe('USSD flows', () => {
  let app: Express;
  let providers: ReturnType<typeof createFakeProviders>;
  let n = 0;

  beforeAll(async () => {
    await up();
  });
  beforeEach(async () => {
    await truncateAll();
    providers = createFakeProviders();
    app = createApp(providers);
  });
  afterAll(closePool);

  const newPhone = () => `+23320${String(1_000_000 + (n += 1) + Math.floor(Math.random() * 900) * 1000).slice(-7)}`;

  /** Run a session: one callback per prefix of the path, as a handset would. */
  async function dial(phone: string, presses: string[], sessionId = crypto.randomUUID()) {
    let reply = '';
    for (let i = 0; i <= presses.length; i += 1) {
      const res = await request(app)
        .post('/v1/ussd/callback')
        .query({ key: 'dev-ussd-key' })
        .type('form')
        .send({ sessionId, serviceCode: '*384*123#', phoneNumber: phone, text: presses.slice(0, i).join('*') });
      expect(res.status).toBe(200);
      expect(res.text.length).toBeLessThanOrEqual(160);
      reply = res.text;
      if (reply.startsWith('END') && i < presses.length) throw new Error(`session ended early: ${reply}`);
    }
    return { reply, sessionId, screens: presses.length + 1 };
  }

  /** What a worker types to pick a job from a list: its code without the J. */
  const digits = (shortCode: string) => shortCode.slice(1);

  async function poster() {
    const p = await withTransaction((tx) => makeUser(tx, { role: 'poster' }));
    const { access_token } = await identity.issueTokens(p.id, 'poster');
    return { ...p, token: access_token as string };
  }

  it('refuses a callback without the shared key', async () => {
    const res = await request(app)
      .post('/v1/ussd/callback')
      .type('form')
      .send({ sessionId: 's', phoneNumber: '+233241234567', text: '' });
    expect(res.text).toMatch(/^END /);
  });

  it('finds work by area and applies in 5 screens, creating the account on apply', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();

    const browse = await dial(phone, ['1', '1']);
    expect(browse.reply).toContain(`${digits(job.short_code)}. Weekend waiter`);
    // Viewing created nothing.
    expect(await withTransaction((tx) => identity.getUserByPhone(tx, phone))).toBeNull();

    const s = await dial(phone, ['1', '1', digits(job.short_code), '1']);
    expect(s.screens).toBeLessThanOrEqual(5);
    expect(s.reply).toMatch(/^END Applied to J\d+/);

    const { rows } = await getPool().query(
      `SELECT a.channel, u.created_via FROM applications a JOIN users u ON u.id = a.worker_id WHERE u.phone = $1`,
      [phone],
    );
    expect(rows).toEqual([{ channel: 'ussd', created_via: 'ussd' }]);
  });

  it('applies with a job code, and an aggregator retry of the same press does not apply twice', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();

    for (const typed of [digits(job.short_code), job.short_code.toLowerCase()]) {
      expect((await dial(phone, [typed])).reply).toContain(job.short_code);
    }
    const first = await dial(phone, [job.short_code, '1']);
    expect(first.reply).toContain(`Applied to ${job.short_code}`);
    // Same session, same final press, sent again.
    const retry = await request(app)
      .post('/v1/ussd/callback')
      .query({ key: 'dev-ussd-key' })
      .type('form')
      .send({ sessionId: first.sessionId, phoneNumber: phone, text: `${job.short_code}*1` });
    expect(retry.text).toBe(first.reply);

    // A new session is a new attempt, and the rule says one application per job.
    const again = await dial(phone, [job.short_code, '1']);
    expect(again.reply).toMatch(/already applied/);
    const { rows } = await getPool().query('SELECT count(*)::int AS n FROM applications WHERE job_id = $1', [job.id]);
    expect(rows[0].n).toBe(1);
  });

  it('sends job details by SMS', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();
    const s = await dial(phone, [job.short_code, '2']);
    expect(s.reply).toContain('sent by SMS');
    const sms = providers.sms.sent.find((m) => m.to === phone);
    expect(sms?.body).toContain(job.short_code);
    expect(sms!.body.length).toBeLessThanOrEqual(160);
  });

  it('demo step 5: confirms done, says not paid after the poster marked paid, and a report opens', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();
    await dial(phone, [job.short_code, '1']);
    const appId = (await getPool().query('SELECT id FROM applications WHERE job_id = $1', [job.id])).rows[0].id;

    const auth = { Authorization: `Bearer ${p.token}` };
    const agreement = await request(app)
      .post(`/v1/applications/${appId}/accept`)
      .set(auth)
      .set('Idempotency-Key', crypto.randomUUID());
    expect(agreement.status).toBe(201);
    // The USSD user hears about it by SMS.
    expect(providers.sms.sent.some((m) => m.to === phone && m.body.includes('You got the job'))).toBe(true);

    await request(app)
      .post(`/v1/agreements/${agreement.body.id}/paid`)
      .set(auth)
      .set('Idempotency-Key', crypto.randomUUID())
      .send({ declaration: 'marked_paid' });

    const s = await dial(phone, ['3', digits(job.short_code), '1', '2']);
    expect(s.screens).toBeLessThanOrEqual(5);
    expect(s.reply).toMatch(/WERK will review/);

    const c = await getPool().query('SELECT worker_confirmed_at FROM completions WHERE agreement_id = $1', [agreement.body.id]);
    expect(c.rows[0].worker_confirmed_at).toBeTruthy();
    const r = await getPool().query(`SELECT type, status FROM reports WHERE agreement_id = $1`, [agreement.body.id]);
    expect(r.rows).toEqual([{ type: 'not_paid', status: 'open' }]);
  });

  it('reports a problem in 4 screens', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();
    await dial(phone, [job.short_code, '1']);
    const appId = (await getPool().query('SELECT id FROM applications WHERE job_id = $1', [job.id])).rows[0].id;
    await request(app)
      .post(`/v1/applications/${appId}/accept`)
      .set({ Authorization: `Bearer ${p.token}` })
      .set('Idempotency-Key', crypto.randomUUID());

    const s = await dial(phone, ['4', digits(job.short_code), '3']);
    expect(s.reply).toMatch(/^END Report sent/);
    const r = await getPool().query(`SELECT type FROM reports`);
    expect(r.rows).toEqual([{ type: 'unsafe' }]);
  });

  it('lets the owner of an agent-registered number confirm, and blocks applying until then', async () => {
    const agent = await withTransaction((tx) => makeUser(tx, { role: 'agent' }));
    const phone = newPhone();
    await withTransaction((tx) =>
      identity.registerWorker(tx, {
        id: crypto.randomUUID(),
        agentId: agent.id,
        phone,
        name: 'Abena',
        area: 'Kejetia',
        categories: ['moving'],
        consent: true,
      }),
    );
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));

    const blocked = await dial(phone, [job.short_code, '1']);
    expect(blocked.reply).toMatch(/Confirm your WERK account first/);

    const ask = await dial(phone, ['5']);
    expect(ask.reply).toMatch(/registered you for WERK as Abena/);
    const yes = await dial(phone, ['5', '1']);
    expect(yes.reply).toMatch(/account is active/);

    const ok = await dial(phone, [job.short_code, '1']);
    expect(ok.reply).toMatch(/Applied/);
  });

  it('removes an agent registration its owner declines', async () => {
    const agent = await withTransaction((tx) => makeUser(tx, { role: 'agent' }));
    const phone = newPhone();
    await withTransaction((tx) =>
      identity.registerWorker(tx, {
        id: crypto.randomUUID(),
        agentId: agent.id,
        phone,
        name: 'Kwame',
        area: 'Adum',
        categories: ['errands'],
        consent: true,
      }),
    );
    const no = await dial(phone, ['5', '2']);
    expect(no.reply).toMatch(/Removed/);
    expect(await withTransaction((tx) => identity.getUserByPhone(tx, phone))).toBeNull();
  });

  it('asks a first-time USSD worker for their name under My account', async () => {
    const p = await poster();
    const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();
    const applied = await dial(phone, [job.short_code, '1']);
    expect(applied.reply).toMatch(/add your name/);
    const saved = await dial(phone, ['5', 'Akosua']);
    expect(saved.reply).toMatch(/name is saved/);
    const me = await dial(phone, ['5']);
    expect(me.reply).toContain('Akosua');
  });

  it('pages a long job list three at a time', async () => {
    const p = await poster();
    for (let i = 0; i < 5; i += 1) await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
    const phone = newPhone();
    const page1 = await dial(phone, ['1', '5']);
    expect(page1.reply).toMatch(/9\. More/);
    const page2 = await dial(phone, ['1', '5', '9']);
    expect(page2.reply).not.toMatch(/9\. More/);
    expect(page2.reply.split('\n').filter((l) => /^\d{4}\. /.test(l))).toHaveLength(2);
  });

  // The aggregator resends every key pressed so far, so a wrong key stays in
  // the path for the rest of the session. It must not block what follows.
  describe('after a wrong key', () => {
    /** An accepted job for a new USSD worker, as the poster leaves it. */
    async function hired() {
      const p = await poster();
      const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
      const phone = newPhone();
      await dial(phone, [job.short_code, '1']);
      const appId = (await getPool().query('SELECT id FROM applications WHERE job_id = $1', [job.id])).rows[0].id;
      await request(app)
        .post(`/v1/applications/${appId}/accept`)
        .set({ Authorization: `Bearer ${p.token}` })
        .set('Idempotency-Key', crypto.randomUUID());
      return { phone, job };
    }

    it('says so and shows the same menu again', async () => {
      const phone = newPhone();
      expect((await dial(phone, ['7'])).reply).toMatch(/^CON Wrong key[\s\S]*1\. Find work/);
      expect((await dial(phone, ['1', '8'])).reply).toMatch(/^CON Wrong key[\s\S]*1\. Adum/);
    });

    it('takes the next choice on the main menu', async () => {
      const s = await dial(newPhone(), ['7', '1']);
      expect(s.reply).toMatch(/1\. Adum/);
      expect(s.reply).not.toMatch(/Wrong key/);
    });

    it('still applies once, to the job picked, with a wrong key on every screen', async () => {
      const p = await poster();
      const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
      const s = await dial(newPhone(), ['7', '1', '8', '1', '5', digits(job.short_code), '6', '1']);
      expect(s.reply).toContain(`Applied to ${job.short_code}`);
      const { rows } = await getPool().query('SELECT job_id FROM applications');
      expect(rows).toEqual([{ job_id: job.id }]);
    });

    it('goes back from the menu on the screen, not from the wrong key', async () => {
      expect((await dial(newPhone(), ['1', '8', '0'])).reply).toMatch(/1\. Find work/);
    });

    it('records done and paid once each', async () => {
      const { phone, job } = await hired();
      const s = await dial(phone, ['3', '8', digits(job.short_code), '7', '1', '5', '1']);
      expect(s.reply).toMatch(/Payment confirmed/);
      const { rows } = await getPool().query('SELECT count(*)::int AS n FROM payment_events');
      expect(rows[0].n).toBe(1);
    });

    it('sends the report that was picked', async () => {
      const { phone, job } = await hired();
      expect((await dial(phone, ['4', '9', digits(job.short_code), '7', '3'])).reply).toMatch(/^END Report sent/);
      expect((await getPool().query('SELECT type FROM reports')).rows).toEqual([{ type: 'unsafe' }]);
    });

    it('lets an agent-registered owner still answer', async () => {
      const agent = await withTransaction((tx) => makeUser(tx, { role: 'agent' }));
      const phone = newPhone();
      await withTransaction((tx) =>
        identity.registerWorker(tx, { id: crypto.randomUUID(), agentId: agent.id, phone, name: 'Abena', area: 'Kejetia', categories: ['moving'], consent: true }),
      );
      expect((await dial(phone, ['5', '7'])).reply).toMatch(/^CON Wrong key[\s\S]*Abena/);
      expect((await dial(phone, ['5', '7', '1'])).reply).toMatch(/account is active/);
    });

    /** A well-formed code that is not this job's. */
    const otherThan = (shortCode: string) => (shortCode === 'J9999' ? '9998' : '9999');

    // A number that fits the menu but has nothing behind it (a mistyped code,
    // More on the last page) is kept in the path: whether it exists depends on the
    // database, and skipping it could turn a later Apply into another job's.
    it('a number with no job behind it never applies to another job, and 0 returns to the list', async () => {
      const p = await poster();
      const job = await withTransaction((tx) => makeJob(tx, { posterId: p.id }));
      const phone = newPhone();
      for (const miss of [otherThan(job.short_code), '9']) {
        expect((await dial(phone, ['1', '1', miss])).reply).toMatch(/^CON [\s\S]*0\. Back/);
        expect((await dial(phone, ['1', '1', miss, '1', '1'])).reply).toMatch(/^CON /);
        expect((await dial(phone, ['1', '1', miss, '0'])).reply).toContain(digits(job.short_code));
      }
      expect((await getPool().query('SELECT count(*)::int AS n FROM applications')).rows[0].n).toBe(0);
    });

    it('a number with no agreement behind it confirms nothing', async () => {
      const { phone, job } = await hired();
      expect((await dial(phone, ['3', otherThan(job.short_code), '1', '1'])).reply).toMatch(/^CON [\s\S]*0\. Back/);
      expect((await dial(phone, ['3', otherThan(job.short_code), '0'])).reply).toContain(digits(job.short_code));
      expect((await getPool().query('SELECT worker_confirmed_at FROM completions WHERE worker_confirmed_at IS NOT NULL')).rows).toEqual([]);
    });
  });

  // The path is replayed on every press, so a choice must name the job itself.
  // A list position would mean another job once the list has changed.
  describe('when a list changes between two presses', () => {
    /** One key press: the whole path so far, in one session. */
    async function press(phone: string, sessionId: string, keys: string[]) {
      const res = await request(app)
        .post('/v1/ussd/callback')
        .query({ key: 'dev-ussd-key' })
        .type('form')
        .send({ sessionId, serviceCode: '*384*123#', phoneNumber: phone, text: keys.join('*') });
      expect(res.status).toBe(200);
      expect(res.text.length).toBeLessThanOrEqual(160);
      return res.text;
    }

    /** The key a list offers for this job, read off the screen as a worker would. */
    function keyOnScreen(list: string, shortCode: string): string {
      const line = list.replace(/^CON /, '').split('\n').find((l) => l.includes(digits(shortCode)));
      const key = line?.match(/^(\d+)\. /)?.[1];
      if (!key) throw new Error(`${shortCode} is not offered on: ${list}`);
      return key;
    }

    /** A job starting `days` from now: lists sort by start time. */
    async function jobStartingIn(posterId: string, days: number) {
      const job = await withTransaction((tx) => makeJob(tx, { posterId }));
      await getPool().query('UPDATE jobs SET starts_at = $2 WHERE id = $1', [job.id, new Date(Date.now() + days * 86_400_000)]);
      return job;
    }

    const appliedTo = async () => (await getPool().query('SELECT job_id FROM applications')).rows.map((r) => r.job_id);

    /** A worker looking at job A's screen, one press from applying. */
    async function lookingAtA() {
      const p = await poster();
      const a = await jobStartingIn(p.id, 2);
      const b = await jobStartingIn(p.id, 3);
      const phone = newPhone();
      const sessionId = crypto.randomUUID();
      const keys = ['1', '5', keyOnScreen(await press(phone, sessionId, ['1', '5']), a.short_code)];
      expect(await press(phone, sessionId, keys)).toContain(a.short_code);
      return { p, a, b, phone, sessionId, keys };
    }

    it('Apply never goes to another job when the one shown fills', async () => {
      const { a, phone, sessionId, keys } = await lookingAtA();
      await getPool().query(`UPDATE jobs SET status = 'filled' WHERE id = $1`, [a.id]);
      const reply = await press(phone, sessionId, [...keys, '1']);
      expect(await appliedTo()).toEqual([]);
      expect(reply).not.toMatch(/Applied/);
      expect(reply).toContain(a.short_code);
      // 0 leaves the filled job, then returns to the list without it.
      expect(await press(phone, sessionId, [...keys, '1', '0', '0'])).not.toContain(digits(a.short_code));
    });

    it('Apply goes nowhere once the job shown has started', async () => {
      const { a, phone, sessionId, keys } = await lookingAtA();
      await getPool().query(`UPDATE jobs SET starts_at = now() - interval '1 minute' WHERE id = $1`, [a.id]);
      const reply = await press(phone, sessionId, [...keys, '1']);
      expect(await appliedTo()).toEqual([]);
      expect(reply).toContain(`${a.short_code} is not on the list now`);
    });

    it('Apply still goes to the job shown when an earlier one is posted, and a retry adds nothing', async () => {
      const { p, a, phone, sessionId, keys } = await lookingAtA();
      await jobStartingIn(p.id, 1);
      const reply = await press(phone, sessionId, [...keys, '1']);
      expect(reply).toContain(`Applied to ${a.short_code}`);
      await jobStartingIn(p.id, 0.5);
      expect(await press(phone, sessionId, [...keys, '1'])).toBe(reply);
      expect(await appliedTo()).toEqual([a.id]);
    });

    it('Details by SMS are those of the job shown', async () => {
      const { p, a, phone, sessionId, keys } = await lookingAtA();
      await jobStartingIn(p.id, 1);
      await press(phone, sessionId, [...keys, '2']);
      const sms = providers.sms.sent.filter((m) => m.to === phone);
      expect(sms).toHaveLength(1);
      expect(sms[0]!.body).toContain(a.short_code);
    });

    /** Apply and get accepted, for a job starting in `days`. */
    async function hire(p: Awaited<ReturnType<typeof poster>>, phone: string, days: number) {
      const job = await jobStartingIn(p.id, days);
      await dial(phone, [job.short_code, '1']);
      const appId = (await getPool().query('SELECT id FROM applications WHERE job_id = $1', [job.id])).rows[0].id;
      const res = await request(app)
        .post(`/v1/applications/${appId}/accept`)
        .set({ Authorization: `Bearer ${p.token}` })
        .set('Idempotency-Key', crypto.randomUUID());
      expect(res.status).toBe(201);
      return { ...job, agreementId: res.body.id as string };
    }

    it('Confirm done and paid stay on the job picked, even once newer ones push it off the list', async () => {
      const p = await poster();
      const phone = newPhone();
      const a = await hire(p, phone, 1);
      const sessionId = crypto.randomUUID();
      const keys = ['3', keyOnScreen(await press(phone, sessionId, ['3']), a.short_code)];
      expect(await press(phone, sessionId, keys)).toContain(a.short_code);

      await hire(p, phone, 2);
      expect(await press(phone, sessionId, [...keys, '1'])).toContain(`${a.short_code} is marked done`);
      await hire(p, phone, 3);
      await hire(p, phone, 4);
      expect(await press(phone, sessionId, [...keys, '1', '1'])).toMatch(/Payment confirmed/);

      const done = await getPool().query('SELECT agreement_id FROM completions WHERE worker_confirmed_at IS NOT NULL');
      expect(done.rows).toEqual([{ agreement_id: a.agreementId }]);
      const paid = await getPool().query('SELECT agreement_id FROM payment_events');
      expect(paid.rows).toEqual([{ agreement_id: a.agreementId }]);
    });

    it('a report is about the job picked', async () => {
      const p = await poster();
      const phone = newPhone();
      const a = await hire(p, phone, 1);
      const sessionId = crypto.randomUUID();
      const keys = ['4', keyOnScreen(await press(phone, sessionId, ['4']), a.short_code)];
      await press(phone, sessionId, keys);
      await hire(p, phone, 2);
      expect(await press(phone, sessionId, [...keys, '3'])).toContain(`Report sent for ${a.short_code}`);
      expect((await getPool().query('SELECT agreement_id FROM reports')).rows).toEqual([{ agreement_id: a.agreementId }]);
    });
  });
});
