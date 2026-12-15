import { formatPay, describePay, type PayUnit } from '@/lib/money';

/**
 * A pay figure. Shows the compact form and carries the spoken form for screen
 * readers, because "GHS 80.00/shift" is read out as letters and punctuation.
 *
 * This is the only place pay is rendered. Formatting money inline anywhere else
 * is how a float or a missing decimal gets shipped.
 */
export function Pay({ pesewas, unit }: { pesewas: number; unit: PayUnit }) {
  return (
    <span className="font-semibold tabular-nums text-copper">
      <span aria-hidden="true">{formatPay(pesewas, unit)}</span>
      <span className="sr-only">{describePay(pesewas, unit)}</span>
    </span>
  );
}
