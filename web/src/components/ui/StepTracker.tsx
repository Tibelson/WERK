import type { Step, StepState } from '@/lib/progress';
import { formatStamp } from '@/lib/when';
import { Icon } from './Icon';

const NODE = 24;

const SPOKEN: Record<StepState, string> = { done: 'done', current: 'next', todo: 'not yet' };

/**
 * Accepted ●━━━━◉─────○ Paid. Ink as far as the job has come, half a segment
 * towards the next stop, grey for the rest. Stacks when three labels no longer
 * fit side by side: a very narrow card, or large text (the width it checks is
 * in rem).
 */
export function StepTracker({ steps, label = 'Progress' }: { steps: Step[]; label?: string }) {
  return (
    <div className="@container">
      <ol
        // Safari drops the list role when the markers are hidden.
        role="list"
        aria-label={label}
        className="flex flex-col gap-3.5 @min-[16rem]:flex-row @min-[16rem]:gap-0"
      >
        {steps.map((step, i) => {
          const isFirst = i === 0;
          const isLast = i === steps.length - 1;
          const next = steps[i + 1];
          const detail = step.detail ?? (step.at ? formatStamp(step.at) : null);
          return (
            <li
              key={step.title}
              aria-current={step.state === 'current' ? 'step' : undefined}
              className={`relative flex min-w-0 gap-3 @min-[16rem]:flex-1 @min-[16rem]:flex-col @min-[16rem]:gap-2 ${
                isFirst
                  ? ''
                  : isLast
                    ? '@min-[16rem]:items-end @min-[16rem]:text-right'
                    : '@min-[16rem]:items-center @min-[16rem]:text-center'
              }`}
            >
              {next ? <Bar from={step.state} to={next.state} index={i} count={steps.length} /> : null}
              <Node state={step.state} />
              <p className="min-w-0 leading-snug @min-[16rem]:px-0.5">
                <span
                  className={`block text-sm ${
                    step.state === 'done' ? 'font-semibold text-ink' : 'text-muted'
                  }`}
                >
                  {step.title}
                  <span className="sr-only">
                    , {SPOKEN[step.state]}
                    {detail ? ', ' : ''}
                  </span>
                </span>
                {detail ? <span className="block text-xs text-muted">{detail}</span> : null}
              </p>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Node({ state }: { state: StepState }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: NODE, height: NODE }}
      className={`grid shrink-0 place-items-center rounded-full transition-colors duration-300 ${
        state === 'done'
          ? 'bg-ink text-on-ink'
          : state === 'current'
            ? 'border-[2.5px] border-ink bg-page'
            : 'bg-track'
      }`}
    >
      {state === 'done' ? <Icon name="tick" size={15} strokeWidth={3} /> : null}
      {state === 'current' ? <span className="size-2 rounded-full bg-ink" /> : null}
    </span>
  );
}

/**
 * The line to the next node. The steps share the width equally, but the first
 * and last node sit at the outer edges and the others in the middle, so the
 * outer segments are half a step longer.
 */
function Bar({
  from,
  to,
  index,
  count,
}: {
  from: StepState;
  to: StepState;
  index: number;
  count: number;
}) {
  const outer = Number(index === 0) + Number(index === count - 2);
  const fill = from !== 'done' ? 0 : to === 'done' ? 1 : 0.5;
  return (
    <span
      aria-hidden="true"
      style={{
        left: index === 0 ? NODE : `calc(50% + ${NODE / 2}px)`,
        width: `calc(${100 + outer * 50}% - ${NODE + (outer * NODE) / 2}px)`,
        top: NODE / 2 - 1.5,
      }}
      className="absolute hidden h-[3px] bg-track @min-[16rem]:block"
    >
      <span
        style={{ transform: `scaleX(${fill})` }}
        className="block h-full origin-left bg-ink transition-transform duration-300 ease-out"
      />
    </span>
  );
}
