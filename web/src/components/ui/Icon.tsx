/**
 * The small line icons shared by the navigation, cards and buttons. Inline SVG,
 * not an icon font (rules/web.md), drawn in the colour of the text around them.
 * Always decorative: the words or the `aria-label` next to one say what it is.
 */

const PATHS = {
  /** A briefcase. */
  jobs: 'M4 8.5h16V19a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM9 8.5V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2.5M4 13.5h16',
  add: 'M12 5.5v13M5.5 12h13',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
  /** An ID card. */
  id: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8.5 12a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zM5.75 15.5a2.75 2.75 0 0 1 5.5 0M14 10h4M14 14h4',
  /** A flag, for reports. */
  report: 'M6 21V4M6 4.5h11.5l-2.5 4 2.5 4H6',
  /** A page of text, for details and terms. */
  details: 'M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM13.5 3v4.5H18M9 12.5h6M9 16.5h6',
  phone:
    'M6.6 4h2.7l1.6 4-2 1.6a11 11 0 0 0 5.5 5.5l1.6-2 4 1.6v2.7a2 2 0 0 1-2.2 2A16 16 0 0 1 4.6 6.2 2 2 0 0 1 6.6 4z',
  back: 'M19 12H5.5M11 6l-6 6 6 6',
  tick: 'M6 12.5l4 4 8-8.5',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 20,
  strokeWidth = 1.75,
  className = '',
}: {
  name: IconName;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
