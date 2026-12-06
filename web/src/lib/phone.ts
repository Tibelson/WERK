/**
 * Phone number handling.
 *
 * A phone number is the primary identifier in WERK and is personal data under
 * Act 843. It must never reach a log, a URL, an analytics event or an error
 * message unmasked (privacy-review skill, AGENTS.md rule 8).
 */

/**
 * Normalise what someone typed into E.164, or null if it isn't a Ghana number.
 * Accepts `024 123 4567`, `0241234567`, `+233 24 123 4567`, `233241234567`.
 */
export function normalizePhone(input: string): string | null {
  const digits = input.trim().replace(/[\s()-]/g, '');
  let e164: string;
  if (digits.startsWith('+233')) e164 = digits;
  else if (digits.startsWith('233')) e164 = `+${digits}`;
  else if (digits.startsWith('0')) e164 = `+233${digits.slice(1)}`;
  else return null;
  return /^\+233[0-9]{9}$/.test(e164) ? e164 : null;
}

/**
 * `+233241234567` → `+23324****567`.
 *
 * Keeps the country code plus network prefix so the user recognises their own
 * number, and the last three digits so support can confirm it — while hiding
 * enough that the log line isn't a phone book. Matches the convention in
 * AGENTS.md rule 8.
 */
export function maskPhone(phone: string): string {
  const normalized = normalizePhone(phone) ?? phone;
  if (normalized.length < 10) return '****';
  return `${normalized.slice(0, 6)}****${normalized.slice(-3)}`;
}
