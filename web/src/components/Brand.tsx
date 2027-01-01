import Link from 'next/link';

/**
 * The WERK brand: the W mark, the WERK wordmark and the WORK • EARN • GROW
 * tagline (docs/design-system.md, matches BrandLockup in ios Theme.swift).
 *
 * The wordmark and tagline are real text, never images, so they scale,
 * translate and read aloud. The mark is the one small raster image the web app
 * ships (public/brand-mark.webp, 264×118 = 2x the largest size shown); it is
 * decorative next to the text, so alt="". It is silver, so it only ever sits
 * on ink.
 */

const MARK_SRC = '/brand-mark.webp';
const MARK_RATIO = 264 / 118;

function BrandMark({ height }: { height: number }) {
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

/** "WER" in the colour around it + "K" in copper. Reads as "WERK". */
function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`wordmark ${className}`}>
      WER<span className="k">K</span>
    </span>
  );
}

function Tagline() {
  return (
    <p className="tagline" aria-label="Work, earn, grow">
      <span aria-hidden="true">
        WORK <span className="dot">•</span> EARN <span className="dot">•</span> GROW
      </span>
    </p>
  );
}

/**
 * The ink brand card for the sign-in and offline pages: mark, wordmark and
 * tagline. The wordmark is the h1 unless the page has a heading of its own.
 */
export function BrandLockup({ as: Heading = 'h1' }: { as?: 'h1' | 'p' }) {
  return (
    <div className="hero flex flex-col items-center gap-3.5 px-4 py-9 text-center">
      <BrandMark height={52} />
      <Heading className="m-0">
        <Wordmark className="text-4xl" />
      </Heading>
      <Tagline />
    </div>
  );
}

/** The brand in a header, with the name of the area under it. Links to its first page. */
export function BrandLink({ href, area }: { href: string; area: string }) {
  return (
    <Link href={href} className="flex min-h-11 items-center gap-2.5 rounded-input">
      <span className="grid size-10 place-items-center rounded-xl bg-ink">
        <BrandMark height={14} />
      </span>
      <span className="flex flex-col gap-1">
        <Wordmark className="text-lg leading-none" />
        <span className="text-xs leading-none text-muted">{area}</span>
      </span>
    </Link>
  );
}
