/**
 * The WERK brand: the W mark, the WERK wordmark and the WORK • EARN • GROW
 * tagline (docs/design-system.md, matches BrandLockup in ios Theme.swift).
 *
 * The wordmark and tagline are real text, never images, so they scale,
 * translate and read aloud. The mark is the one small raster image the web app
 * ships (public/brand-mark.webp, 264×118 = 2x the largest size shown); it is
 * decorative next to the text, so alt="".
 */

const MARK_SRC = '/brand-mark.webp';
const MARK_RATIO = 264 / 118;

export function BrandMark({ height }: { height: number }) {
  return (
    // Plain <img>: next/image is unoptimised in this app (next.config.ts) and
    // would only add a wrapper. Explicit width/height avoid layout shift.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={MARK_SRC}
      alt=""
      width={Math.round(height * MARK_RATIO)}
      height={height}
      decoding="async"
      className="block shrink-0"
    />
  );
}

/** "WER" in paper + "K" in copper. Reads as "WERK". */
export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`}>
      WER<span className="k">K</span>
    </span>
  );
}

export function Tagline() {
  return (
    <p className="tagline" aria-label="Work, earn, grow">
      <span aria-hidden="true">
        WORK <span className="dot">•</span> EARN <span className="dot">•</span> GROW
      </span>
    </p>
  );
}

/** Mark + wordmark + tagline, for the sign-in screens. The wordmark is the h1. */
export function BrandLockup({ as: Heading = 'h1' }: { as?: 'h1' | 'p' }) {
  return (
    <div className="flex flex-col items-center gap-3.5 text-center">
      <BrandMark height={59} />
      <Heading className="m-0">
        <Wordmark className="text-4xl" />
      </Heading>
      <Tagline />
    </div>
  );
}
