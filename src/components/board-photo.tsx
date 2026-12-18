/**
 * The shop's "ROAD TO BARBER" board, kept at its own 4:3 at every width so the
 * lettering is never cropped: here it is the headline, not a backdrop darkened
 * to set copy on.
 *
 * The edges fade into the page's ink, the foot always and the right side once
 * the links sit beside it, so the photo has no visible frame.
 */
const BOARD_FADE =
  'after:absolute after:inset-0 after:bg-linear-to-b after:from-night/10 after:via-transparent after:via-45% after:to-ink ' +
  'split:before:absolute split:before:inset-0 split:before:z-10 split:before:bg-linear-to-r split:before:from-transparent split:before:from-80% split:before:to-ink'

/** Decorative: the name under it says what the picture does. The page's LCP, so fetched first. */
export function BoardPhoto() {
  return (
    <div className={`relative aspect-4/3 w-full overflow-hidden split:absolute split:inset-x-0 split:top-0 ${BOARD_FADE}`} aria-hidden="true">
      <img
        src="/hero-road-to-barber-1200.webp"
        srcSet="/hero-road-to-barber-760.webp 760w, /hero-road-to-barber-1200.webp 1200w, /hero-road-to-barber-1920.webp 1920w"
        sizes="(min-width: 900px) 60vw, (min-width: 640px) and (orientation: landscape) 60vw, 100vw"
        width={1200}
        height={900}
        alt=""
        className="block size-full object-cover brightness-125 contrast-106"
        decoding="async"
        fetchPriority="high"
      />
    </div>
  )
}
