/**
 * Dates as text. The locale and the timezone are fixed so the server and the
 * browser write the same string: letting either guess causes a hydration
 * mismatch. Ghana has one timezone, and every WERK job is in Ghana.
 */

function formatter(options: Intl.DateTimeFormatOptions): (iso: string) => string {
  const format = new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'Africa/Accra' });
  return (iso) => format.format(new Date(iso));
}

const time = { hour: '2-digit', minute: '2-digit' } as const;
const day = { day: 'numeric', month: 'short' } as const;

/** "Sat 12 Dec, 08:00": when a job starts, in lists. */
export const formatWhen = formatter({ weekday: 'short', ...day, ...time });

/** "Saturday 12 December at 08:00": when a job starts, on its own page. */
export const formatWhenLong = formatter({
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  ...time,
});

/** "12 Dec, 08:00": when something was recorded. */
export const formatStamp = formatter({ ...day, ...time });

/** "12 Dec" */
export const formatDay = formatter(day);

/** "08:00" */
export const formatTime = formatter(time);
