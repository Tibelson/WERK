/**
 * Re-exported as `template.tsx` in each area. A template mounts again on every
 * navigation, so the page that arrives settles into place.
 *
 * One per top folder under a layout, not one for the whole layout: a template
 * only remounts when the segment right below it changes, so one at `(poster)`
 * would sit still between /jobs and /jobs/new.
 */
export function PageSettle({ children }: { children: React.ReactNode }) {
  return <div className="page-settle">{children}</div>;
}
