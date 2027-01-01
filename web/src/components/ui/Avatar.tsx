import { Icon } from './Icon';

/** What the API sends in `name` for a person who gave none, or left. */
const PLACEHOLDERS = new Set(['Worker', 'Poster', 'WERK poster', 'Deleted user']);

/** The person's own name, or null when `name` is missing or a placeholder. */
export function givenName(name?: string | null): string | null {
  const trimmed = name?.trim();
  return trimmed && !PLACEHOLDERS.has(trimmed) ? trimmed : null;
}

/** First and last word that start with a letter: "Kofi (WERK agent)" → "KA". */
export function initials(name?: string | null): string {
  const letters = (givenName(name) ?? '')
    .split(/\s+/)
    .map((word) => [...word][0] ?? '')
    .filter((first) => /\p{L}/u.test(first));
  return [letters[0], letters.length > 1 ? letters.at(-1) : ''].join('').toUpperCase();
}

/**
 * Initials in an ink disc, or a person when there is no name to take them from.
 * WERK has no profile photos (data budget, privacy). Decorative: the name is
 * always written next to it.
 */
export function Avatar({ name, size = 44 }: { name?: string | null; size?: number }) {
  const letters = initials(name);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      className="grid shrink-0 select-none place-items-center rounded-full bg-ink font-bold leading-none text-on-ink"
    >
      {letters || <Icon name="person" size={Math.round(size * 0.5)} strokeWidth={2} />}
    </span>
  );
}
