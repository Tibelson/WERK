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

/** "Sat 12 Dec 10:00" in Ghana time, where a bare weekday could mean next week. */
export function whenFull(d: Date | string): string {
  const [day, time] = when(d).split(' ');
  const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Accra' }).format(new Date(d));
  return `${day} ${date} ${time}`;
}

/** Cut to `n` characters, at a word if one ends near there: "Chair and..". */
export function clip(s: string, n: number): string {
  if (s.length <= n) return s;
  const cut = s.slice(0, Math.max(1, n - 2));
  const space = cut.lastIndexOf(' ');
  return `${(space > n / 2 ? cut.slice(0, space) : cut).trimEnd()}..`;
}

/**
 * Shorten free text (titles, places) only as far as the screen needs, longest
 * first, so the numbered options after it are never the part that is lost.
 */
export function squeeze(texts: string[], render: (texts: string[]) => string): string {
  const room = MAX_SCREEN - 'CON '.length;
  let max = Math.max(0, ...texts.map((t) => t.length));
  let body = render(texts);
  while (body.length > room && max > 3) {
    max -= 1;
    body = render(texts.map((t) => clip(t, max)));
  }
  return body;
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
