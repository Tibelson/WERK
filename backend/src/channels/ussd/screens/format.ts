/**
 * Formatting for USSD screens: short, plain, no emojis (ussd-screen skill).
 * Money is shown compactly as GHS80 or GHS80.50 to save characters, which a
 * first-time user still reads correctly ("GHS80/shift").
 */

export const MAX_SCREEN = 160;

export function ghs(pesewas: number | string): string {
  const p = Number(pesewas);
  const cedis = Math.floor(p / 100);
  const rest = p % 100;
  return rest === 0 ? `GHS${cedis}` : `GHS${cedis}.${String(rest).padStart(2, '0')}`;
}

/** "Sat 10:00" in Ghana time. */
export function when(d: Date | string): string {
  const date = new Date(d);
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'Africa/Accra' }).format(date);
  const time = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Accra',
  }).format(date);
  return `${day} ${time}`;
}

export function clip(s: string, n: number): string {
  return s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}.`;
}

/**
 * Last line of defence: never send more than 160 characters, whatever the data
 * (a long job title, a long area name). Screens are written to fit; this only
 * stops a surprise from breaking the session on a real handset.
 */
export function fit(screen: string): string {
  return screen.length <= MAX_SCREEN ? screen : `${screen.slice(0, MAX_SCREEN - 1)}.`;
}

export const con = (body: string) => fit(`CON ${body}`);
export const end = (body: string) => fit(`END ${body}`);
