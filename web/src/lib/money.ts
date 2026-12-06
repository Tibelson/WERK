/**
 * Money handling. WERK stores money as **integer pesewas** (AGENTS.md rule 1):
 * 8000 pesewas = GHS 80.00. Nothing in this file accepts or returns a float
 * amount, and no other module formats money inline.
 */

import type { components } from './api/schema';

export type PayUnit = components['schemas']['PayUnit'];

const PESEWAS_PER_CEDI = 100;

const UNIT_SHORT: Record<PayUnit, string> = {
  hour: 'hr',
  shift: 'shift',
  task: 'task',
};

const UNIT_SPOKEN: Record<PayUnit, string> = {
  hour: 'per hour',
  shift: 'per shift',
  task: 'per task',
};

/**
 * `8000` → `"GHS 80.00"`. Always two decimal places, so a pay figure never
 * renders as "GHS 80" next to "GHS 80.50" in the same list.
 */
export function formatMoney(pesewas: number): string {
  if (!Number.isInteger(pesewas)) {
    throw new TypeError(`Money must be integer pesewas, received ${pesewas}`);
  }
  const negative = pesewas < 0;
  const abs = Math.abs(pesewas);
  const cedis = Math.floor(abs / PESEWAS_PER_CEDI);
  const rest = abs % PESEWAS_PER_CEDI;
  const body = `GHS ${cedis.toLocaleString('en-GH')}.${String(rest).padStart(2, '0')}`;
  return negative ? `-${body}` : body;
}

/** `8000, 'shift'` → `"GHS 80.00/shift"`. For list rows, where space is tight. */
export function formatPay(pesewas: number, unit: PayUnit): string {
  return `${formatMoney(pesewas)}/${UNIT_SHORT[unit]}`;
}

/**
 * Screen-reader text. `8000, 'shift'` → `"80 Ghana cedis per shift"`.
 *
 * "GHS 80.00/shift" is read aloud as letters and punctuation, which is useless.
 * Every pay figure needs this on an `aria-label` (accessibility-check skill).
 */
export function describePay(pesewas: number, unit: PayUnit): string {
  if (!Number.isInteger(pesewas)) {
    throw new TypeError(`Money must be integer pesewas, received ${pesewas}`);
  }
  const cedis = Math.floor(pesewas / PESEWAS_PER_CEDI);
  const rest = pesewas % PESEWAS_PER_CEDI;
  const cediPart = `${cedis} Ghana ${cedis === 1 ? 'cedi' : 'cedis'}`;
  const pesewaPart = rest > 0 ? ` and ${rest} ${rest === 1 ? 'pesewa' : 'pesewas'}` : '';
  return `${cediPart}${pesewaPart} ${UNIT_SPOKEN[unit]}`;
}

/**
 * Parse what a poster typed into integer pesewas. Accepts `"80"`, `"80.50"`,
 * `"GHS 80"`, `"1,200.75"`. Returns null on anything it can't trust —
 * the caller shows a field error rather than guessing.
 */
export function parseCedisToPesewas(input: string): number | null {
  const cleaned = input.trim().replace(/^GHS\s*/i, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = '0', frac = ''] = cleaned.split('.');
  const pesewas = Number(whole) * PESEWAS_PER_CEDI + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(pesewas) ? pesewas : null;
}
