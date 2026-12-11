/**
 * The photograph's scrim, and the reason it is this heavy on the left.
 *
 * The photograph has its own white lettering running diagonally across the
 * middle of the frame, right through where the h1 sits. Rather than crop or
 * zoom the picture to push that text clear of the copy (which cannot hold
 * across breakpoints without a scale factor per width), the left of the frame
 * is taken most of the way to black. The board is already near-black there, so
 * what this suppresses is only its lettering, and the picture reads as
 * emerging from the dark towards the clipper on the right.
 *
 * Pseudo-elements on the wrapper and not a gradient over the whole hero,
 * because the band's background has to stay flat behind the section's own
 * edges: a scrim that extended past the picture would darken what is below.
 *
 * From 700px: ::after is the left-to-right weight, ::before a light
 * top-to-bottom one under it. On a phone the copy is full-width, so a
 * left-to-right scrim would leave the lede on the bright half of the picture;
 * ::after is weighted bottom-up instead (the words are the lower two thirds
 * of a short band, and the top is where the picture gets to be a picture).
 */
const SCRIM =
  'after:absolute after:inset-0 after:bg-linear-to-b after:from-night/50 after:via-night/80 after:via-40% after:to-night/94 ' +
  'md:after:bg-scrim-side ' +
  'md:before:absolute md:before:inset-0 md:before:bg-linear-to-b md:before:from-night/5 md:before:to-night/50'

/**
 * The homepage hero's photograph: the shop's "ROAD TO BARBER" board.
 *
 * <img> rather than a CSS background so the browser gets a srcset to pick from:
 * the band is full-bleed, so on a phone it would otherwise pull the same 274KB
 * file a 1440px monitor does. fetchpriority high because this is the LCP
 * element on the site's most-visited page.
 *
 * aria-hidden with an empty alt: everything the picture says in words — the
 * shop's name — the h1 beside it already says, so describing it again would
 * only make the hero read twice.
 */
/**
 * The band is far wider than the 4:3 frame at every size above a phone, so
 * cover crops top and bottom rather than either side: the whole width of the
 * board is always in shot, pulled up off centre because its lower half is
 * empty vinyl. On a phone cover crops sideways instead, so the position is
 * held right of centre because the clipper is the half worth keeping.
 *
 * The board was shot in a dim room and the file is honest about it: left
 * alone under the scrim, the band reads as flat black and the picture is not
 * there at all. Lifted here rather than baked into the webp so the source
 * stays the photograph as taken.
 */
const IMAGE =
  'block size-full object-cover object-[62%_45%] brightness-150 contrast-106 md:object-[50%_46%]'

export function HeroPhoto() {
  return (
    <div className={`absolute inset-0 -z-10 overflow-hidden ${SCRIM}`} aria-hidden="true">
      <img
        src="/hero-road-to-barber-1920.webp"
        srcSet="/hero-road-to-barber-760.webp 760w, /hero-road-to-barber-1200.webp 1200w, /hero-road-to-barber-1920.webp 1920w"
        sizes="100vw"
        width={1920}
        height={1440}
        alt=""
        className={IMAGE}
        decoding="async"
        fetchPriority="high"
      />
    </div>
  )
}
