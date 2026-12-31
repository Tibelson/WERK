/**
 * The status filter above a queue. Plain links: each one is a page of its own,
 * so the filter works without JavaScript and survives a reload.
 */
export function FilterTabs({
  path,
  tabs,
  active,
}: {
  path: string;
  tabs: readonly { key: string; label: string }[];
  active: string;
}) {
  return (
    <nav
      aria-label="Filter by status"
      className="mb-5 inline-flex max-w-full flex-wrap gap-1 rounded-[1.75rem] border border-line bg-card p-1"
    >
      {tabs.map((t) => (
        <a
          key={t.key}
          href={`${path}?status=${t.key}`}
          aria-current={active === t.key ? 'page' : undefined}
          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold ${
            active === t.key
              ? 'border-field bg-page text-ink'
              : 'border-transparent text-muted hover:text-ink'
          }`}
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}
