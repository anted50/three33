/**
 * The product page's gallery: our photos (product_images, the admin's), then
 * the brand's (product_media, from the portfolio import).
 *
 * The admin's list often holds brand photos already, linked from the same
 * CDN: production's does for most products. So a brand item whose file is
 * already in our list is left out, or the gallery shows it twice. Files are
 * matched by name, since the same file comes with different query strings
 * (`?v=`, `&width=`) and sometimes through the brand's own hostname.
 */
export type GalleryItem =
  | { kind: 'image'; url: string; alt: string | null }
  | { kind: 'video'; url: string; posterUrl: string; alt: string | null }

/** A gallery has a few dozen items at most; past this the input is wrong. */
const GALLERY_ITEMS_MAX = 200

/** The file's name, without folders or query: what two links to one file share. */
export function fileNameOf(url: string): string {
  // A base makes our relative /products/… paths parse too.
  const pathname = new URL(url, 'https://base.invalid').pathname
  const name = pathname.slice(pathname.lastIndexOf('/') + 1)
  return decodeURIComponent(name).toLowerCase()
}

export function mergeGallery(ours: GalleryItem[], brand: GalleryItem[]): GalleryItem[] {
  if (ours.length + brand.length > GALLERY_ITEMS_MAX) {
    throw new Error(`mergeGallery: ${ours.length + brand.length} items is more than ${GALLERY_ITEMS_MAX}`)
  }
  const ourFiles = new Set(ours.map((item) => fileNameOf(item.url)))
  // The brand's first photo is its packshot; when we have ours, ours stands in for it.
  const brandShown = ours.length > 0 ? brand.slice(1) : brand
  const extra = brandShown.filter((item) => !ourFiles.has(fileNameOf(item.url)))
  return [...ours, ...extra]
}
