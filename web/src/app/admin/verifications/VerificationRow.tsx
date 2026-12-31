'use client';

import { useActionState, useState, useTransition } from 'react';
import type { Verification } from '@/lib/api/client';
import { decideVerification, getIdImageUrl, type DecisionState } from './actions';
import { Badge } from '@/components/ui/Badge';
import { Icon } from '@/components/ui/Icon';
import { formatStamp } from '@/lib/when';

const ID_TYPE: Record<Verification['id_type'], string> = {
  ghana_card: 'Ghana Card',
  voter: 'Voter ID',
  passport: 'Passport',
};

/**
 * One ID submission in the admin queue.
 *
 * The image is **not** rendered until a reviewer clicks. It then loads from a
 * short-lived signed URL fetched on demand. This is the single most sensitive
 * payload in WERK: loading every ID photo into a list view would be both a
 * privacy problem and the biggest page on the site.
 */
export function VerificationRow({ item: initial }: { item: Verification }) {
  const [state, action, pending] = useActionState<DecisionState, FormData>(decideVerification, {});
  // The list is client state, so after a decision the row renders from the
  // server's answer rather than waiting for a full reload.
  const item = state.item?.id === initial.id ? state.item : initial;
  const [showReject, setShowReject] = useState(false);
  const [image, setImage] = useState<{ url?: string; error?: string } | null>(null);
  const [loadingImage, startLoadImage] = useTransition();

  const idType = ID_TYPE[item.id_type] ?? item.id_type;
  const decided = item.status !== 'pending' || !!state.ok;

  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-[1_1_16rem] items-start gap-3">
          <span
            aria-hidden="true"
            className="grid size-[46px] shrink-0 place-items-center rounded-full bg-page"
          >
            <Icon name="id" size={23} />
          </span>
          <div className="min-w-0">
            <p className="font-semibold leading-snug text-ink">{idType}</p>
            <p className="mt-0.5 text-sm text-muted">
              Person <span className="font-mono">{item.user_id.slice(0, 8)}</span>
            </p>
            <p className="text-sm text-muted">Submitted {formatStamp(item.created_at)}</p>
            {item.status !== 'pending' && item.reviewed_at ? (
              <p className="text-sm text-muted">Reviewed {formatStamp(item.reviewed_at)}</p>
            ) : null}
            <p className="mt-2">
              {item.status === 'approved' ? (
                <Badge tone="ok" srText="Approved">
                  Approved
                </Badge>
              ) : item.status === 'rejected' ? (
                <Badge tone="danger" srText="Rejected">
                  Rejected
                </Badge>
              ) : (
                <Badge tone="warn" srText="Awaiting review">
                  Pending
                </Badge>
              )}
            </p>
            {item.status === 'rejected' && item.reason ? (
              <p className="mt-2 max-w-prose wrap-anywhere text-sm text-ink">
                <span className="font-semibold">Reason: </span>
                {item.reason}
              </p>
            ) : null}
            {/* The raw ID number is never returned by the API — only a hash is
                stored — so there is nothing to display here, by design. */}
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {item.has_image ? (
            <button
              type="button"
              disabled={loadingImage}
              onClick={() =>
                startLoadImage(async () => {
                  const res = await getIdImageUrl(item.id);
                  setImage(res.url ? { url: res.url } : { error: res.error });
                })
              }
              className="btn-secondary w-full sm:w-auto"
            >
              {loadingImage ? 'Opening…' : image?.url ? 'Reload ID photo' : 'View ID photo'}
            </button>
          ) : (
            <span className="text-sm text-muted">No photo</span>
          )}

          {!decided ? (
            <>
              <form action={action} className="flex-1">
                <input type="hidden" name="verification_id" value={item.id} />
                <input type="hidden" name="decision" value="approve" />
                <button type="submit" disabled={pending} className="btn-primary">
                  Approve
                </button>
              </form>
              <button
                type="button"
                onClick={() => setShowReject((v) => !v)}
                aria-expanded={showReject}
                className="btn-danger flex-1"
              >
                Reject…
              </button>
            </>
          ) : null}
        </div>
      </div>

      {showReject && !decided ? (
        <form action={action} className="mt-4 rounded-sheet border border-line bg-page p-4">
          <input type="hidden" name="verification_id" value={item.id} />
          <input type="hidden" name="decision" value="reject" />
          <label htmlFor={`reason-${item.id}`} className="block text-sm font-medium text-ink">
            Why is this being rejected?
          </label>
          <p id={`reason-hint-${item.id}`} className="mb-2 mt-0.5 text-sm text-muted">
            The person sees this, so say what they need to fix.
          </p>
          <input
            id={`reason-${item.id}`}
            name="reason"
            required
            aria-describedby={`reason-hint-${item.id}`}
            placeholder="Photo is too blurry to read the card number"
            className="field"
          />
          <button
            type="submit"
            disabled={pending}
            className="btn-danger-fill mt-3 w-full sm:w-auto"
          >
            {pending ? 'Recording…' : 'Confirm rejection'}
          </button>
        </form>
      ) : null}

      {image?.url ? (
        <figure className="mt-4">
          {/* Plain <img> on purpose. next/image would proxy this through the
              optimiser and cache the result — but this is a short-lived signed
              URL for an ID document: caching it outlives the signature and
              copies sensitive data somewhere we did not audit. The LCP warning
              does not apply to an admin-only, click-to-load image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image.url}
            alt={`Submitted ${idType} for review`}
            className="max-h-80 max-w-full rounded-input border border-line"
          />
          <figcaption className="mt-2 text-sm text-muted">
            This link expires shortly and is not cached. Viewing it is recorded in the audit log.
          </figcaption>
        </figure>
      ) : null}

      {image?.error ? (
        <p role="alert" className="mt-3 text-sm font-medium text-danger">
          {image.error}
        </p>
      ) : null}

      {state.error || state.ok ? (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`mt-3 text-sm font-medium ${state.error ? 'text-danger' : 'text-ok'}`}
        >
          {state.error ?? state.ok}
        </p>
      ) : null}
    </li>
  );
}
