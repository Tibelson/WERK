import { Avatar, givenName } from './Avatar';
import { Icon } from './Icon';

/** Digits and a leading +, or null when there is nothing a phone could dial. */
function dialable(phone?: string | null): string | null {
  const digits = phone?.replace(/\D/g, '');
  if (!digits) return null;
  return phone?.trim().startsWith('+') ? `+${digits}` : digits;
}

/**
 * The person on the other side of an agreement, with a round button to call
 * them. The number is only ever in the link, never on the screen.
 */
export function ContactCard({
  name,
  role,
  phone,
}: {
  /** Leave out when unknown: the card then says "Worker" or "Poster". */
  name?: string | null;
  role: 'Worker' | 'Poster';
  /** Null until the server releases it, after acceptance. */
  phone?: string | null;
}) {
  const known = givenName(name);
  const number = dialable(phone);
  return (
    <div className="flex items-center gap-3 rounded-[34px] bg-tint p-2.5">
      <Avatar name={known} size={48} />
      <p className="min-w-0 flex-1 wrap-anywhere leading-snug">
        <span className="block font-semibold text-ink">{known ?? (name?.trim() || role)}</span>
        {known ? <span className="block text-sm text-muted">{role}</span> : null}
        {number ? null : (
          <span className="block text-sm text-muted">No phone number to call</span>
        )}
      </p>
      {number ? (
        <a
          href={`tel:${number}`}
          aria-label={`Call ${known ?? `the ${role.toLowerCase()}`}`}
          className="btn-primary size-12 shrink-0 p-0"
        >
          <Icon name="phone" size={22} />
        </a>
      ) : null}
    </div>
  );
}
