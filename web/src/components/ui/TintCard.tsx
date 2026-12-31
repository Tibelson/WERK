import { Icon, type IconName } from './Icon';

/**
 * The details block: a pale blue frame with a quiet heading, and a white sheet
 * of label/value rows inside it. Children are `DetailRow`s and nothing else,
 * because they go in a <dl>; a note or a button goes in `footer`.
 */
export function TintCard({
  id,
  title,
  icon = 'details',
  footer,
  children,
}: {
  /** Id for the heading, unique on the page. It names the section. */
  id: string;
  title: string;
  icon?: IconName;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="tint-card">
      <h2 id={id} className="eyebrow flex items-center gap-2 px-3 pb-3 pt-1.5">
        <Icon name={icon} size={18} />
        {title}
      </h2>
      <div className="tint-card-sheet @container">
        <dl className="space-y-3.5 text-sm">{children}</dl>
        {footer ? <div className="mt-4 text-sm text-muted">{footer}</div> : null}
      </div>
    </section>
  );
}

/**
 * One row: the label on the left, the value in bold on the right. The value
 * drops under its label when the card is narrow or the text is large.
 */
export function DetailRow({
  label,
  stacked = false,
  children,
}: {
  label: string;
  /** Always under the label and in normal weight, for a paragraph of text. */
  stacked?: boolean;
  children: React.ReactNode;
}) {
  if (stacked) {
    return (
      <div>
        <dt className="text-muted">{label}</dt>
        <dd className="mt-1 max-w-prose whitespace-pre-line wrap-anywhere text-ink">{children}</dd>
      </div>
    );
  }
  return (
    <div className="@min-[14rem]:flex @min-[14rem]:items-baseline @min-[14rem]:justify-between @min-[14rem]:gap-4">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 wrap-anywhere font-semibold text-ink @min-[14rem]:text-right">
        {children}
      </dd>
    </div>
  );
}
