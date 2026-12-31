/**
 * Status chip: a soft tint with an **icon and words**, never colour alone
 * (accessibility-check skill): a poster reading this outdoors on a cheap screen,
 * or a colour-blind admin, must get the same information. Each tone has an icon
 * of its own shape for the same reason.
 *
 * Icons are inline SVG. No icon font: that would be a font file the user pays
 * data for (rules/web.md).
 */

/** `warn` is anything pending: it needs someone, or is waiting to be sent or checked. */
export type BadgeTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE: Record<BadgeTone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-pending-soft text-pending',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
  neutral: 'bg-line text-ink',
};

const ICON: Record<BadgeTone, string> = {
  // Tick in a disc
  ok: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-1.1 10.2L3.9 8.2l1-1 2 2 4.2-4.2 1 1z',
  // Clock
  warn: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.75 2.9h1.5v3.8l2.6 1.55-.75 1.25-3.35-2z',
  // Exclamation mark in a triangle
  danger: 'M8 1.5 15.2 14H.8zM7.3 6v4h1.4V6zm0 5v1.4h1.4V11z',
  // Letter i in a disc
  info: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.75 3h1.5v1.6h-1.5zm0 3h1.5v5h-1.5z',
  // Ring
  neutral: 'M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m0 1.7a5.3 5.3 0 1 1 0 10.6A5.3 5.3 0 0 1 8 2.7',
};

export function Badge({
  tone = 'neutral',
  children,
  srText,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
  /** Longer spoken text, when the visible label is abbreviated. */
  srText?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.8125rem] font-semibold leading-tight ${TONE[tone]}`}
    >
      <svg
        width="14"
        height="14"
        viewBox="0 0 16 16"
        fill="currentColor"
        fillRule="evenodd"
        aria-hidden="true"
        className="shrink-0"
      >
        <path d={ICON[tone]} />
      </svg>
      <span aria-hidden={srText ? true : undefined}>{children}</span>
      {srText ? <span className="sr-only">{srText}</span> : null}
    </span>
  );
}

/** Verification tier, worded as a worker or poster would understand it. */
export function VerifiedBadge({ tier }: { tier: 'phone' | 'id_submitted' | 'id_verified' }) {
  if (tier === 'id_verified') {
    return (
      <Badge tone="ok" srText="Identity verified">
        Verified
      </Badge>
    );
  }
  if (tier === 'id_submitted') {
    return (
      <Badge tone="warn" srText="Identity check pending">
        ID pending
      </Badge>
    );
  }
  return (
    <Badge tone="neutral" srText="Phone number confirmed only">
      Phone only
    </Badge>
  );
}
