import type { ProductContentKind, ProductContentLocale } from '~/db/schema'
import { toRichHtml } from '~/lib/rich-text'

/**
 * Shapes a product's product_comparisons and product_content rows into what
 * the product page draws. Pure, so the rules are tested without a database.
 */

export interface PortfolioComparison {
  beforeUrl: string
  afterUrl: string
  alt: string | null
}

export interface PortfolioBlock {
  locale: ProductContentLocale
  title: string | null
  /** Sanitised by lib/rich-text here, on the server. */
  bodyHtml: string
}

export interface Portfolio {
  comparisons: PortfolioComparison[]
  features: Array<PortfolioBlock & { iconSvg: string | null }>
  explainers: PortfolioBlock[]
  styles: Array<PortfolioBlock & { image: string | null; linkUrl: string | null }>
  /** The product tabs, in the order the page lists them. */
  tabs: Array<PortfolioBlock & { kind: PortfolioTabKind }>
}

export type PortfolioTabKind = 'details' | 'how_to_use' | 'ingredients' | 'description'

/** Details first: hold and finish are what a buyer compares; the description repeats ours. */
const TAB_ORDER: readonly PortfolioTabKind[] = ['details', 'how_to_use', 'ingredients', 'description']

export interface PortfolioComparisonRow {
  beforeUrl: string
  afterUrl: string
  alt: string | null
  sortOrder: number
}

export interface PortfolioContentRow {
  kind: ProductContentKind
  locale: ProductContentLocale
  title: string | null
  bodyHtml: string | null
  iconSvg: string | null
  imageUrl: string | null
  linkUrl: string | null
  sortOrder: number
}

function bySortOrder<Row extends { sortOrder: number }>(rows: Row[]): Row[] {
  return [...rows].sort((a, b) => a.sortOrder - b.sortOrder)
}

/**
 * Rich-text editors sometimes leave line breaks at the edges of paragraphs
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
  return {
    locale: row.locale,
    title: row.title,
    bodyHtml: tidyParagraphs(toRichHtml(row.bodyHtml)),
  }
}

export function toPortfolio(
  comparisons: PortfolioComparisonRow[],
  content: PortfolioContentRow[],
): Portfolio {
  const ofKind = (kind: ProductContentKind) =>
    bySortOrder(content.filter((row) => row.kind === kind))

  const tabs: Portfolio['tabs'] = []
  for (const kind of TAB_ORDER) {
    for (const row of ofKind(kind)) {
      const block = blockOf(row)
      if (block.bodyHtml !== '') tabs.push({ kind, ...block })
    }
  }

  return {
    comparisons: bySortOrder(comparisons).map((row) => ({
      beforeUrl: row.beforeUrl,
      afterUrl: row.afterUrl,
      alt: row.alt,
    })),
    features: ofKind('feature').map((row) => ({
      ...blockOf(row),
      iconSvg: row.iconSvg,
    })),
    explainers: ofKind('explainer').map(blockOf),
    styles: ofKind('style').map((row) => ({
      ...blockOf(row),
      image: row.imageUrl,
      linkUrl: row.linkUrl,
    })),
    tabs,
  }
}
