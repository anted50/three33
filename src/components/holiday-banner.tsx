/**
 * Seasonal: the holiday banner at the top of /products. To take it down,
 * delete this file and its one <HolidayBanner /> in routes/products.index.tsx.
 * Its font goes with it if nothing else has taken up --font-display by
 * then: drop the token and the @fontsource import in app.css, and the package.
 *
 * The photo is Uppercut Deluxe's own 2026 bundles banner, served from their
 * Shopify CDN as the shop asked, not copied here. Shopify resizes on the
 * `width` parameter, so the srcset costs nothing; it serves WebP to browsers
 * that ask for it. 1600x650 is the source's own size, the largest it gives.
 */
const SRC = 'https://uppercutdeluxe.com/cdn/shop/files/UD-BundlesGifting-Banner-1600.webp?v=1793574461'
const WIDTHS = [800, 1200, 1600] as const

/**
 * Uppercut Deluxe's wordmark, the one in their own site header, from the same
 * CDN. A red badge with white type, so it reads on the dark scrim as it is.
 * 520x196 is the source's own size; the widths cover its 1x and 2x renders.
 */
const LOGO_SRC = 'https://uppercutdeluxe.com/cdn/shop/files/UCDLogo-Web.png?v=1666331609'
const LOGO_WIDTHS = [160, 320, 520] as const

/**
 * Full bleed under the site header, above the breadcrumbs. The photo is
 * busy (tinsel and fairy lights), so a flat scrim darkens all of it for the
 * white type, and a second one deepens the middle, where the type sits.
 * Taller on a phone than the photo's own 2.5:1, cropped at the sides, so the
 * headline has room; the tins sit in the middle and survive the crop.
 */
export function HolidayBanner() {
  return (
    <section aria-label="Holiday Cheers" className="relative isolate flex h-60 items-center justify-center overflow-hidden bg-night sm:h-72 lg:h-96">
      <img
        src={`${SRC}&width=1200`}
        srcSet={WIDTHS.map((w) => `${SRC}&width=${w} ${w}w`).join(', ')}
        sizes="100vw"
        width={1600}
        height={650}
        alt=""
        className="absolute inset-0 -z-10 size-full object-cover"
        decoding="async"
        fetchPriority="high"
        referrerPolicy="no-referrer"
      />
      <div className="absolute inset-0 -z-10 bg-night/55" aria-hidden />
      <div className="absolute inset-0 -z-10 bg-radial from-night/45 to-transparent to-70%" aria-hidden />

      <div className="flex flex-col items-center gap-4 px-(--gutter) text-center text-white lg:gap-6">
        <img
          src={`${LOGO_SRC}&width=320`}
          srcSet={LOGO_WIDTHS.map((w) => `${LOGO_SRC}&width=${w} ${w}w`).join(', ')}
          sizes="(min-width: 1024px) 208px, (min-width: 640px) 160px, 128px"
          width={520}
          height={196}
          alt="Uppercut Deluxe"
          className="h-auto w-32 sm:w-40 lg:w-52"
          decoding="async"
          referrerPolicy="no-referrer"
        />
        <p className="font-display text-7xl leading-none font-bold tracking-wide uppercase sm:text-9xl lg:text-10xl">
          Holiday Cheers
        </p>
      </div>
    </section>
  )
}
