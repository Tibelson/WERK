import { formatMoney, formatPer, describePay, type PayUnit } from '@/lib/money';

/**
 * A pay figure: `GHS 80.00 / shift`, the amount in bold ink and the unit in
 * muted. Carries the spoken form for screen readers, because the visible one
 * is read out as letters and punctuation. Takes its size from the parent.
 *
 * This is the only place pay is rendered. Formatting money inline anywhere else
 * is how a float or a missing decimal gets shipped.
 */
export function Pay({ pesewas, unit }: { pesewas: number; unit: PayUnit }) {
  return (
    <span className="tabular-nums text-ink">
      <span aria-hidden="true">
        <span className="font-bold">{formatMoney(pesewas)}</span>{' '}
        <span className="font-normal text-muted">{formatPer(unit)}</span>
      </span>
      <span className="sr-only">{describePay(pesewas, unit)}</span>
    </span>
  );
}
