/**
 * Status badge. Always renders an **icon and text**, never colour alone
 * (accessibility-check skill): a poster reading this outdoors on a cheap screen,
 * or a colour-blind admin, must get the same information.
 *
 * Icons are inline SVG. No icon font — that would be a font file the user pays
 * data for (rules/web.md).
 */

export type BadgeTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONE: Record<BadgeTone, string> = {
  ok: 'bg-ok-50 text-ok-700 ring-ok-700/20',
  warn: 'bg-warn-50 text-warn-700 ring-warn-700/20',
  danger: 'bg-danger-50 text-danger-700 ring-danger-700/20',
  info: 'bg-info-50 text-info-700 ring-info-700/20',
  neutral: 'bg-gray-100 text-gray-700 ring-gray-700/20',
};

function Icon({ tone }: { tone: BadgeTone }) {
  const common = { width: 14, height: 14, viewBox: '0 0 16 16', 'aria-hidden': true } as const;
  switch (tone) {
    case 'ok':
      return (
        <svg {...common} fill="currentColor">
          <path d="M6.2 11.8 2.9 8.5l1.1-1.1 2.2 2.2 5-5 1.1 1.1z" />
        </svg>
      );
    case 'warn':
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1.5 15 14H1zM7.3 6v4h1.4V6zm0 5v1.4h1.4V11z" />
        </svg>
      );
    case 'danger':
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.7 3h1.4v5H7.3zm0 6h1.4v1.5H7.3z" />
        </svg>
      );
    default:
      return (
        <svg {...common} fill="currentColor">
          <path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1m-.7 3h1.4v1.5H7.3zm0 3h1.4v5H7.3z" />
        </svg>
      );
  }
}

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
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONE[tone]}`}
    >
      <Icon tone={tone} />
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
