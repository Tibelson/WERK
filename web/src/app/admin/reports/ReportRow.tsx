'use client';

import { useActionState } from 'react';
import type { Report } from '@/lib/api/client';
import { resolveReport, type ResolveState } from './actions';
import { Badge, type BadgeTone } from '@/components/ui/Badge';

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
    <li className="border-b border-gray-100 py-4">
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
          <p className="mt-2 font-mono text-xs text-gray-500">
            agreement {report.agreement_id.slice(0, 8)} · reported by{' '}
            {report.reporter_id.slice(0, 8)}
          </p>
          {report.details ? (
            <p className="mt-2 max-w-prose whitespace-pre-line text-sm text-gray-800">
              {report.details}
            </p>
          ) : null}
          {report.resolution ? (
            <p className="mt-2 max-w-prose rounded bg-ok-50 p-2 text-sm text-ok-700">
              <span className="font-medium">Resolution: </span>
              {report.resolution}
            </p>
          ) : null}
        </div>
        <p className="shrink-0 text-sm text-gray-600">
          {new Intl.DateTimeFormat('en-GB', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
            timeZone: 'Africa/Accra',
          }).format(new Date(report.created_at))}
        </p>
      </div>

      {open ? (
        <form action={action} className="mt-3 rounded-md bg-gray-50 p-3">
          <input type="hidden" name="report_id" value={report.id} />
          <label htmlFor={`res-${report.id}`} className="block text-sm font-medium text-gray-900">
            What was decided?
          </label>
          <p id={`res-hint-${report.id}`} className="mb-1 text-xs text-gray-500">
            Both sides may rely on this. Say what you checked and what the outcome is.
          </p>
          <textarea
            id={`res-${report.id}`}
            name="resolution"
            rows={2}
            required
            aria-describedby={`res-hint-${report.id}`}
            className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={pending}
            className="mt-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {pending ? 'Saving…' : 'Resolve report'}
          </button>
        </form>
      ) : null}

      {state.error || state.ok ? (
        <p
          role={state.error ? 'alert' : 'status'}
          className={`mt-2 text-sm ${state.error ? 'text-danger-700' : 'text-ok-700'}`}
        >
          {state.error ?? state.ok}
        </p>
      ) : null}
    </li>
  );
}
