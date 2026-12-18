/**
 * Sized copies of the brand's images. Shopify's CDN resizes on request with a
 * `width` parameter, and the brand's originals are 1000–2000px: far more
 * bytes than a thumbnail or a card needs.
 *
 * Other URLs (our own /products packshots) come back unchanged, since a
 * `width` means nothing to them.
 */
const CDN_ORIGIN = 'https://cdn.shopify.com'
const WIDTH_PX_MAX = 4_000

function isResizable(url: string): boolean {
  return url.startsWith(`${CDN_ORIGIN}/`)
}

export function cdnImageUrl(url: string, widthPx: number): string {
  if (!Number.isInteger(widthPx) || widthPx <= 0 || widthPx > WIDTH_PX_MAX) {
    throw new Error(`cdnImageUrl: width ${widthPx} is not a whole number of pixels up to ${WIDTH_PX_MAX}`)
  }
  if (!isResizable(url)) return url
  const parsed = new URL(url)
  parsed.searchParams.set('width', String(widthPx))
  return parsed.toString()
}

/** A srcset of the given widths, or undefined where the host cannot resize. */
export function cdnSrcSet(url: string, widthsPx: readonly number[]): string | undefined {
  if (!isResizable(url)) return undefined
  return widthsPx.map((width) => `${cdnImageUrl(url, width)} ${width}w`).join(', ')
}
