import { assert } from '~/lib/assert'
import { toRichHtml } from '~/lib/rich-text'

/**
 * Shapes a product's product_media and product_content rows (the brand's
 * portfolio, see scripts/brand-portfolio) into what the product page draws.
 * Pure, so the rules are tested without a database.
 */

export interface PortfolioImage {
  url: string
  alt: string | null
  width: number | null
  height: number | null
}

/**
 * One gallery position. A video carries its still frame: phones show the
 * still until tapped, which is how the brand's own page treats them, and the
 * page loads none of the video until then.
 */
export type PortfolioGalleryItem =
  | ({ kind: 'image' } & PortfolioImage)
  | ({ kind: 'video'; posterUrl: string } & PortfolioImage)

export interface PortfolioBlock {
  title: string | null
  /** Sanitised by lib/rich-text here, on the server. */
  bodyHtml: string
}

export interface Portfolio {
  gallery: PortfolioGalleryItem[]
  comparisons: Array<{ before: PortfolioImage; after: PortfolioImage }>
  features: Array<PortfolioBlock & { iconSvg: string | null }>
  explainers: PortfolioBlock[]
  styles: Array<PortfolioBlock & { image: PortfolioImage | null; linkUrl: string | null }>
  /** The brand's product tabs, in the order the page lists them. */
  tabs: Array<PortfolioBlock & { kind: PortfolioTabKind }>
}

export type PortfolioTabKind = 'details' | 'how_to_use' | 'ingredients' | 'description'

/** Details first: hold and finish are what a buyer compares; the brand's description repeats ours. */
const TAB_ORDER: readonly PortfolioTabKind[] = ['details', 'how_to_use', 'ingredients', 'description']

export interface PortfolioMediaRow {
  id: string
  role: 'gallery' | 'hover' | 'before' | 'after' | 'style'
  kind: 'image' | 'video'
  url: string
  posterUrl: string | null
  alt: string | null
  width: number | null
  height: number | null
  viewport: 'all' | 'mobile' | 'desktop'
  sortOrder: number
}

export interface PortfolioContentRow {
  kind: 'description' | 'details' | 'how_to_use' | 'ingredients' | 'explainer' | 'feature' | 'style'
  title: string | null
  bodyHtml: string | null
  iconSvg: string | null
  mediaId: string | null
  linkUrl: string | null
  sortOrder: number
}

function imageOf(row: PortfolioMediaRow): PortfolioImage {
  return { url: row.url, alt: row.alt, width: row.width, height: row.height }
}

function bySortOrder<Row extends { sortOrder: number }>(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder)
}

/**
 * The gallery, one item per position. Where the brand has a video, the import
 * stored the video for desktop and its still for mobile at one position; the
 * still is already the video's poster, so the position becomes one item.
 */
function galleryOf(media: PortfolioMediaRow[]): PortfolioGalleryItem[] {
  const rows = bySortOrder(media.filter((row) => row.role === 'gallery'))
  const items: PortfolioGalleryItem[] = []
  for (const row of rows) {
    if (row.kind === 'video') {
      assert(row.posterUrl !== null, 'a gallery video has a poster')
      items.push({ kind: 'video', posterUrl: row.posterUrl, ...imageOf(row) })
      continue
    }
    const isVideoStill = rows.some(
      (other) => other.kind === 'video' && other.sortOrder === row.sortOrder && other.posterUrl === row.url,
    )
    if (isVideoStill) continue
    items.push({ kind: 'image', ...imageOf(row) })
  }
  return items
}

/** Before/after pairs: the two halves of a pair share a sort_order. */
function comparisonsOf(media: PortfolioMediaRow[]): Portfolio['comparisons'] {
  const befores = bySortOrder(media.filter((row) => row.role === 'before' && row.viewport !== 'mobile'))
  const comparisons: Portfolio['comparisons'] = []
  for (const before of befores) {
    const after = media.find((row) => row.role === 'after' && row.sortOrder === before.sortOrder && row.viewport !== 'mobile')
    // A half without its partner is a broken pair, not half a slider.
    if (after === undefined) continue
    comparisons.push({ before: imageOf(before), after: imageOf(after) })
  }
  return comparisons
}

/**
 * The brand's editor leaves line breaks at the edges of paragraphs
 * (`<p><br> Shape your hair…`), which render as blank lines. Paragraph
 * margins already space them.
 */
function tidyParagraphs(html: string): string {
  return html
    .replace(/<p>(?:\s|&nbsp;|<br>)+/g, '<p>')
    .replace(/(?:\s|&nbsp;|<br>)+<\/p>/g, '</p>')
    .replace(/<p><\/p>/g, '')
    .trim()
}

function blockOf(row: PortfolioContentRow): PortfolioBlock {
  return { title: row.title, bodyHtml: tidyParagraphs(toRichHtml(row.bodyHtml)) }
}

export function toPortfolio(media: PortfolioMediaRow[], content: PortfolioContentRow[]): Portfolio {
  const mediaById = new Map(media.map((row) => [row.id, row]))
  assert(mediaById.size === media.length, 'media ids are unique')
  const ofKind = (kind: PortfolioContentRow['kind']) => bySortOrder(content.filter((row) => row.kind === kind))

  const tabs: Portfolio['tabs'] = []
  for (const kind of TAB_ORDER) {
    for (const row of ofKind(kind)) {
      const block = blockOf(row)
      if (block.bodyHtml !== '') tabs.push({ kind, ...block })
    }
  }

  return {
    gallery: galleryOf(media),
    comparisons: comparisonsOf(media),
    features: ofKind('feature').map((row) => ({ ...blockOf(row), iconSvg: row.iconSvg })),
    explainers: ofKind('explainer').map(blockOf),
    styles: ofKind('style').map((row) => {
      const image = row.mediaId === null ? undefined : mediaById.get(row.mediaId)
      return { ...blockOf(row), image: image === undefined ? null : imageOf(image), linkUrl: row.linkUrl }
    }),
    tabs,
  }
}
