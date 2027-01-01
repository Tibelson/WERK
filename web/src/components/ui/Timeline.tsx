import type { TimelineEvent } from '@/lib/progress';
import { formatDay, formatTime } from '@/lib/when';
import { Icon } from './Icon';

/**
 * What happened and when, oldest first, joined by a dotted line. The time moves
 * above the words when the card is narrow or the text is large.
 */
export function Timeline({ events, label = 'Activity' }: { events: TimelineEvent[]; label?: string }) {
  return (
    <div className="card @container p-4">
      {/* Safari drops the list role when the markers are hidden. */}
      <ol role="list" aria-label={label}>
        {events.map((event) => (
          <li
            key={`${event.at} ${event.text}`}
            className="group grid grid-cols-[1.25rem_1fr] gap-x-3.5 text-sm @min-[16rem]:grid-cols-[3.75rem_1.25rem_1fr]"
          >
            <time
              dateTime={event.at}
              className="col-start-2 row-start-1 pb-1 @min-[16rem]:col-start-1 @min-[16rem]:pb-5 @min-[16rem]:group-last:pb-0"
            >
              <span className="block font-semibold tabular-nums text-ink">
                {formatTime(event.at)}
              </span>
              <span className="block text-xs text-muted">{formatDay(event.at)}</span>
            </time>
            <span
              aria-hidden="true"
              className="col-start-1 row-span-2 row-start-1 flex flex-col items-center gap-1 @min-[16rem]:col-start-2 @min-[16rem]:row-span-1"
            >
              <span className="grid size-5 shrink-0 place-items-center rounded-full bg-ink text-on-ink">
                <Icon name="tick" size={13} strokeWidth={3} />
              </span>
              <span className="mb-1 flex-1 border-l border-dotted border-muted group-last:hidden" />
            </span>
            <p className="col-start-2 row-start-2 pb-5 text-ink group-last:pb-0 @min-[16rem]:col-start-3 @min-[16rem]:row-start-1">
              {event.text}
            </p>
          </li>
        ))}
      </ol>
    </div>
  );
}
