'use client';

import { useActionState, useState, useTransition } from 'react';
import type { Verification } from '@/lib/api/client';
import { decideVerification, getIdImageUrl, type DecisionState } from './actions';
import { Badge } from '@/components/ui/Badge';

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

  const decided = item.status !== 'pending' || !!state.ok;

  return (
    <li className="card mb-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium text-paper">
            {item.id_type.replace('_', ' ')}
            <span className="ml-2 font-mono text-xs font-normal text-muted">
              {item.user_id.slice(0, 8)}
            </span>
          </p>
          <p className="mt-1 text-sm text-muted">
            Submitted{' '}
            {new Intl.DateTimeFormat('en-GB', {
              day: 'numeric',
              month: 'short',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: 'Africa/Accra',
            }).format(new Date(item.created_at))}
          </p>
          <p className="mt-1">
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
            <p className="mt-1 max-w-prose text-sm text-paper">
              <span className="font-medium">Reason: </span>
              {item.reason}
            </p>
          ) : null}
          {item.status !== 'pending' && item.reviewed_at ? (
            <p className="mt-1 text-xs text-muted">
              Reviewed{' '}
              {new Intl.DateTimeFormat('en-GB', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Africa/Accra',
              }).format(new Date(item.reviewed_at))}
            </p>
          ) : null}
          {/* The raw ID number is never returned by the API — only a hash is
              stored — so there is nothing to display here, by design. */}
        </div>

        <div className="flex shrink-0 flex-col items-end gap-2">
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
              className="btn-secondary text-sm"
            >
              {loadingImage ? 'Opening…' : image?.url ? 'Reload ID photo' : 'View ID photo'}
            </button>
          ) : (
            <span className="text-sm text-muted">No photo</span>
          )}

          {!decided ? (
            <div className="flex gap-2">
              <form action={action}>
                <input type="hidden" name="verification_id" value={item.id} />
                <input type="hidden" name="decision" value="approve" />
                <button
                  type="submit"
                  disabled={pending}
                  className="btn-primary min-h-11 w-auto px-4 py-2 text-sm"
                >
                  Approve
                </button>
              </form>
              <button
                type="button"
                onClick={() => setShowReject((v) => !v)}
                aria-expanded={showReject}
                className="btn-danger text-sm"
              >
                Reject…
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {showReject && !decided ? (
        <form action={action} className="mt-3 rounded-[14px] bg-charcoal p-3">
          <input type="hidden" name="verification_id" value={item.id} />
          <input type="hidden" name="decision" value="reject" />
          <label htmlFor={`reason-${item.id}`} className="block text-sm font-medium text-paper">
            Why is this being rejected?
          </label>
          <p id={`reason-hint-${item.id}`} className="mb-1 text-xs text-muted">
            The person sees this, so say what they need to fix.
          </p>
          <input
            id={`reason-${item.id}`}
            name="reason"
            required
            aria-describedby={`reason-hint-${item.id}`}
            placeholder="Photo is too blurry to read the card number"
            className="field text-sm"
          />
          <button
            type="submit"
            disabled={pending}
            className="btn-danger-fill mt-2 text-sm"
          >
            {pending ? 'Recording…' : 'Confirm rejection'}
          </button>
        </form>
      ) : null}

      {image?.url ? (
        <figure className="mt-3">
          {/* Plain <img> on purpose. next/image would proxy this through the
              optimiser and cache the result — but this is a short-lived signed
              URL for an ID document: caching it outlives the signature and
              copies sensitive data somewhere we did not audit. The LCP warning
              does not apply to an admin-only, click-to-load image. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={image.url}
            alt={`Submitted ${item.id_type.replace('_', ' ')} for review`}
            className="max-h-80 rounded-[14px] border border-charcoal"
          />
          <figcaption className="mt-1 text-xs text-muted">
            This link expires shortly and is not cached. Viewing it is recorded in the audit log.
          </figcaption>
        </figure>
      ) : null}

      {image?.error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {image.error}
        </p>
      ) : null}

      {state.error || state.ok ? (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`mt-2 text-sm ${state.error ? 'text-danger' : 'text-ok'}`}
        >
          {state.error ?? state.ok}
        </p>
      ) : null}
    </li>
  );
}
