import { Badge } from '@/components/ui/Badge';

/** How many places a job still has: "3 left", "3 of 4 left" when `total` is known, or "Filled". */
export function PlacesBadge({ remaining, total }: { remaining: number; total?: number }) {
  if (remaining === 0) {
    return (
      <Badge tone="ok" srText="All places filled">
        Filled
      </Badge>
    );
  }
  const count = total === undefined ? `${remaining}` : `${remaining} of ${total}`;
  return (
    <Badge tone="info" srText={`${count} ${(total ?? remaining) === 1 ? 'place' : 'places'} still open`}>
      {count} left
    </Badge>
  );
}
