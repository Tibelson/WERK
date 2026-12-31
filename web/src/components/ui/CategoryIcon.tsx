import type { Schemas } from '@/lib/api/client';

const PATHS: Record<Schemas['Category'], string> = {
  // Fork and knife
  hospitality: 'M6 3.5V8a2.5 2.5 0 0 0 5 0V3.5M8.5 3.5v17M17 20.5v-17c-2 .8-3 3-3 6V13h3',
  // Balloon
  events: 'M12 3.5c3 0 5.2 2.3 5.2 5.4 0 3.4-2.5 6.6-5.2 6.6s-5.2-3.2-5.2-6.6c0-3.1 2.2-5.4 5.2-5.4zM12 15.5l-1.4 2h2.8zM12 17.5c0 1.8-1.6 1.4-1.6 3.2',
  // Shopping bag
  retail: 'M5.8 8h12.4l1 12.5H4.8zM8.8 10.8V7a3.2 3.2 0 0 1 6.4 0v3.8',
  // Broom
  cleaning: 'M20 4l-7.2 7.2M9.8 8.6l5.6 5.6-1.8 2.2c-2.2 2.6-5.6 4-9.6 4.1.1-4 1.5-7.4 4.1-9.6zM8.4 15.6l-1.9 1.9',
  // Box
  moving: 'M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7zM4.5 7.7L12 12l7.5-4.3M12 12v8.5',
  // Bicycle
  errands: 'M6 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM18 19a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM6 15.5l3.2-6.7h6L18 15.5M9.2 8.8l3.3 6.7H6M12.5 15.5l2.7-6.7-1-2.8h2.3M7.6 8.8h3',
  // Clipboard
  stocktaking: 'M9 5H6.5v15.5h11V5H15M9 3.5h6v3H9zM9.5 11.5h5M9.5 15.5h5',
  // Briefcase
  other: 'M4 8.5h16v11H4zM9 8.5V5.5h6v3M4 13.5h16',
};

/**
 * The kind of work, as a picture in a disc. Decorative: it only repeats what
 * the title or the "Kind of work" row says.
 */
export function CategoryIcon({
  category,
  size = 46,
  onCard = false,
}: {
  category: Schemas['Category'];
  /** Diameter of the disc in px. */
  size?: number;
  /** On a grey card the disc is white; on the white page it is pale blue. */
  onCard?: boolean;
}) {
  const icon = Math.round(size * 0.5);
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size }}
      className={`grid shrink-0 place-items-center rounded-full text-ink ${onCard ? 'bg-page' : 'bg-tint'}`}
    >
      <svg
        width={icon}
        height={icon}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {/* A category this build doesn't know yet still gets a picture. */}
        <path d={PATHS[category] ?? PATHS.other} />
      </svg>
    </span>
  );
}
