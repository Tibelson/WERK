'use client';

import { useActionState } from 'react';
import type { Report } from '@/lib/api/client';
import { resolveReport, type ResolveState } from './actions';
import { Badge, type BadgeTone } from '@/components/ui/Badge';
import { formatStamp } from '@/lib/when';

/** Report types, worded plainly. `not_paid` is the one that costs someone money. */
const TYPE_LABEL: Record<string, string> = {
  no_show: 'Worker did not show up',
  not_paid: 'Worker was not paid',
  unsafe: 'Unsafe conditions',
  other: 'Other problem',
};

/** `not_paid` and `unsafe` are the serious ones and are marked as such. */
const TYPE_TONE: Record<string, BadgeTone> = {
  no_show: 'warn',
  not_paid: 'danger',
  unsafe: 'danger',
  other: 'neutral',
};

export function ReportRow({ report: initial }: { report: Report }) {
  const [state, action, pending] = useActionState<ResolveState, FormData>(resolveReport, {});
  const report = state.report?.id === initial.id ? state.report : initial;
  const open = report.status === 'open' && !state.ok;

  return (
    <li className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={TYPE_TONE[report.type] ?? 'neutral'} srText={TYPE_LABEL[report.type]}>
              {TYPE_LABEL[report.type] ?? report.type}
            </Badge>
            {open ? (
              <Badge tone="warn" srText="Still open">
                Open
              </Badge>
            ) : (
              <Badge tone="ok" srText="Already resolved">
                Resolved
              </Badge>
            )}
          </div>
          <p className="mt-3 text-sm text-muted">
            Agreement <span className="font-mono text-ink">{report.agreement_id.slice(0, 8)}</span>
            {' · '}
            Reported by <span className="font-mono text-ink">{report.reporter_id.slice(0, 8)}</span>
          </p>
          {report.details ? (
            <p className="mt-2 max-w-prose whitespace-pre-line wrap-anywhere text-sm text-ink">
              {report.details}
            </p>
          ) : null}
          {report.resolution ? (
            <p className="mt-3 max-w-prose wrap-anywhere rounded-input border border-line bg-page px-3.5 py-3 text-sm text-ink">
              <span className="font-semibold">Resolution: </span>
              {report.resolution}
            </p>
          ) : null}
        </div>
        <p className="shrink-0 text-sm text-muted">{formatStamp(report.created_at)}</p>
      </div>

      {open ? (
        <form action={action} className="mt-4 rounded-sheet border border-line bg-page p-4">
          <input type="hidden" name="report_id" value={report.id} />
          <label htmlFor={`res-${report.id}`} className="block text-sm font-medium text-ink">
            What was decided?
          </label>
          <p id={`res-hint-${report.id}`} className="mb-2 mt-0.5 text-sm text-muted">
            Both sides may rely on this. Say what you checked and what the outcome is.
          </p>
          <textarea
            id={`res-${report.id}`}
            name="resolution"
            rows={2}
            required
            aria-describedby={`res-hint-${report.id}`}
            className="field"
          />
          <button
            type="submit"
            disabled={pending}
            className="btn-primary mt-3"
          >
            {pending ? 'Saving…' : 'Resolve report'}
          </button>
        </form>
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
