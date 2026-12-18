/**
 * Builds data/product-portfolio.json: for each product we sell, the brand's
 * own assets (CDN URLs only, nothing downloaded) and copy, as rows ready for
 * the product_media and product_content tables.
 *
 *   npm run portfolio:build               checks every URL answers 200
 *   npm run portfolio:build -- --offline  skips that check
 *
 * Input is the page snapshots in scripts/brand-portfolio/pages/, taken in a
 * browser with extract.browser.js (the brand's stores rate-limit scripts).
 * This step decides what we keep, so the choices live here, in one place:
 *
 *  - which brand page backs each of our products (PLAN),
 *  - which image is the card hover: the hairstyle tile, or a swatch, or none,
 *  - what a product without its own page borrows (Matte Pomade Midi),
 *  - what a brand page says that is wrong for our tin size (Easy Hold),
 *  - how a screen size changes an asset (see mediaRowsOfGallery).
 *
 * It fails rather than guesses: a new kind of section, an unknown tab, a
 * missing tile or a dead URL stops the build with the product named.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PAGES_DIR = join(ROOT, 'scripts', 'brand-portfolio', 'pages')
const OUTPUT_PATH = join(ROOT, 'data', 'product-portfolio.json')

type Store = 'us' | 'au'
type Viewport = 'all' | 'mobile' | 'desktop'
type Role = 'gallery' | 'hover' | 'before' | 'after' | 'style'
type ContentKind = 'description' | 'details' | 'how_to_use' | 'ingredients' | 'explainer' | 'feature' | 'style'

/** Where each store's files live on Shopify's CDN; their /cdn/shop proxy maps onto these. */
const CDN_FILES_PREFIX: Record<Store, string> = {
  us: 'https://cdn.shopify.com/s/files/1/0353/7879/0540/',
  au: 'https://cdn.shopify.com/s/files/1/0358/1640/7172/',
}

type HoverChoice =
  /** The brand's hairstyle tile with its claim tags, from `from` or the product's own page. */
  | { kind: 'tile'; from?: string }
  /** A close-up of the product itself, for a styler the brand made no tile for. */
  | { kind: 'swatch' }
  | { kind: 'none' }

type ProductPlan = {
  store: Store
  /** The brand page for this exact product, or null when the brand has none. */
  handle: string | null
  hover: HoverChoice
  /**
   * For a product with no page of its own: the page whose copy, features,
   * before/after and styles describe it too.
   */
  borrow?: { handle: string }
  /**
   * What the brand's page has that is wrong for ours, because the brand
   * shows another size of tin: `content` drops tabs (the details tab gives
   * the size), and `tinPhotos` drops gallery photos of the tin itself while
   * keeping the people (hairstyle tile, headshots) and the videos.
   */
  omit?: { content?: ContentKind[]; tinPhotos?: boolean }
}

/**
 * Our product slugs (src: the products table) and the brand page behind each.
 * Hydrating Moisturiser is not here: neither store sells it any more.
 */
const PLAN: Record<string, ProductPlan> = {
  'deluxe-pomade': { store: 'us', handle: 'deluxe-pomade', hover: { kind: 'tile' } },
  'matte-pomade': { store: 'us', handle: 'matte-pomade', hover: { kind: 'tile' } },
  featherweight: { store: 'us', handle: 'featherweight', hover: { kind: 'tile' } },
  clay: { store: 'us', handle: 'clay', hover: { kind: 'tile' } },
  'texture-cream': { store: 'us', handle: 'texture-cream', hover: { kind: 'tile' } },
  'styling-powder': { store: 'us', handle: 'styling-powder', hover: { kind: 'tile' } },
  // Ours is the 30g tin and the brand sells only the 90g, with no Midi page:
  // its hairstyles, videos and copy fit, its size and tin photos do not.
  'easy-hold': {
    store: 'us',
    handle: 'easy-hold',
    hover: { kind: 'tile' },
    omit: { content: ['details'], tinPhotos: true },
  },
  'salt-spray': { store: 'us', handle: 'salt-spray', hover: { kind: 'tile' } },
  'foam-tonic': { store: 'us', handle: 'foam-tonic', hover: { kind: 'tile' } },
  'control-cream': { store: 'us', handle: 'control-cream', hover: { kind: 'tile' } },
  'clay-spray': { store: 'us', handle: 'clay-spray', hover: { kind: 'tile' } },
  // Ours is the 30g tin: the full-size tin is no longer sold.
  'monster-hold': { store: 'us', handle: 'monster-hold-midi', hover: { kind: 'swatch' } },
  // Midis are the same product in a smaller tin, so the full size's tile fits.
  'deluxe-pomade-midi': { store: 'us', handle: 'deluxe-pomade-midi', hover: { kind: 'tile', from: 'deluxe-pomade' } },
  'clay-midi': { store: 'us', handle: 'clay-midi', hover: { kind: 'tile', from: 'clay' } },
  'matte-pomade-midi': {
    store: 'us',
    handle: null,
    hover: { kind: 'tile', from: 'matte-pomade' },
    borrow: { handle: 'matte-pomade' },
    omit: { content: ['details'] },
  },
  'strength-restore-shampoo': { store: 'us', handle: 'strength-and-restore-shampoo', hover: { kind: 'none' } },
  'strength-restore-conditioner': { store: 'us', handle: 'strength-and-restore-conditioner', hover: { kind: 'none' } },
  'clear-scalp': { store: 'us', handle: 'clear-scalp-shampoo', hover: { kind: 'none' } },
  '3-in-1': { store: 'us', handle: '3-in-1-wash', hover: { kind: 'none' } },
  'detox-degrease': { store: 'us', handle: 'detox-and-degrease-shampoo', hover: { kind: 'none' } },
  'beard-oil': { store: 'us', handle: 'beard-oil', hover: { kind: 'none' } },
  'beard-balm': { store: 'us', handle: 'beard-balm', hover: { kind: 'none' } },
  'barber-cape': { store: 'us', handle: 'barber-cape-black', hover: { kind: 'none' } },
  // The US store stopped selling it; the Australian store still does.
  'shave-cream': { store: 'au', handle: 'deluxe-shave-cream', hover: { kind: 'none' } },
}

const UNMATCHED = [{ slug: 'hydrating-moisturiser', reason: 'Neither the US nor the Australian store sells it.' }]

const TAB_KINDS: Record<string, ContentKind> = {
  description: 'description',
  'product details': 'details',
  'how to use': 'how_to_use',
  ingredients: 'ingredients',
}

const ALLOWED_HTML_TAGS = new Set(['p', 'br', 'strong', 'em', 'ul', 'ol', 'li', 'h3'])
const URL_CHECK_CONCURRENCY = 6
const URL_CHECK_TIMEOUT_MS = 15_000
const URL_CHECK_ATTEMPTS_MAX = 3
const URL_COUNT_MAX = 2_000

// --- Snapshot shapes, as extract.browser.js writes them ----------------------

type SnapshotImage = { url: string; alt: string | null; width: number | null; height: number | null; viewport: Viewport }
type GalleryItem = {
  kind: 'image' | 'video'
  url: string
  posterUrl: string | null
  alt: string | null
  width: number | null
  height: number | null
}
type Page = {
  handle: string
  sourceUrl: string
  title: string
  shopifyId: number
  gallery: GalleryItem[]
  tabs: Array<{ title: string; html: string | null }>
  comparisons: Array<{ before: SnapshotImage[]; after: SnapshotImage[] }>
  features: Array<{ title: string | null; html: string | null; iconKey: string | null; iconImage: SnapshotImage | null }>
  explainers: Array<{ title: string | null; html: string | null }>
  styles: Array<{
    heading: string | null
    items: Array<{ title: string | null; html: string | null; images: SnapshotImage[]; linkUrl: string | null }>
  }>
  unknown: unknown[]
}
type Snapshot = { origin: string; extractedAt: string; icons: Record<string, string>; pages: Record<string, Page | { error: string }> }

// --- Output shapes: one row per table row ------------------------------------

type MediaRow = {
  /** Unique within the product; content rows point at media by it. */
  key: string
  role: Role
  kind: 'image' | 'video'
  url: string
  posterUrl: string | null
  alt: string | null
  width: number | null
  height: number | null
  viewport: Viewport
  sortOrder: number
}
type ContentRow = {
  kind: ContentKind
  title: string | null
  bodyHtml: string | null
  iconSvg: string | null
  mediaKey: string | null
  linkUrl: string | null
  sortOrder: number
}
type PortfolioProduct = {
  slug: string
  sourceUrl: string
  brandTitle: string
  shopifyId: number | null
  media: MediaRow[]
  content: ContentRow[]
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`portfolio:build: ${message}`)
}

// --- Leaf helpers --------------------------------------------------------------

/** The CDN URL for a file, whichever of the brand's hostnames the page used. */
function cdnUrl(raw: string, store: Store): string {
  const url = new URL(raw)
  if (url.hostname === 'cdn.shopify.com') return url.toString()
  const isStorefront = url.hostname === 'uppercutdeluxe.com' || url.hostname === 'au.uppercutdeluxe.com'
  assert(isStorefront, `unexpected image host ${url.hostname} in ${raw}`)
  assert(url.pathname.startsWith('/cdn/shop/'), `storefront URL outside /cdn/shop: ${raw}`)
  const canonical = new URL(url.pathname.slice('/cdn/shop/'.length) + url.search, CDN_FILES_PREFIX[store])
  assert(canonical.hostname === 'cdn.shopify.com', `bad canonical URL for ${raw}`)
  return canonical.toString()
}

function fileNameOf(url: string): string {
  return new URL(url).pathname.split('/').pop() ?? ''
}

/**
 * The extractor already reduced copy to a few bare tags. Check it again here,
 * after the JSON round trip and before it goes near a database: this HTML is
 * rendered on our pages and came from someone else's.
 */
function checkedHtml(html: string | null, where: string): string | null {
  if (html === null) return null
  const tidied = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/^(&nbsp;|\s)+/, '')
    .replace(/\s+/g, ' ')
    .trim()
  for (const match of tidied.matchAll(/<\/?([a-zA-Z0-9]+)([^>]*)>/g)) {
    const tag = (match[1] ?? '').toLowerCase()
    assert(ALLOWED_HTML_TAGS.has(tag), `${where}: tag <${tag}> is not allowed`)
    assert((match[2] ?? '').trim() === '', `${where}: <${tag}> has attributes`)
  }
  assert(!/[<>]\s*script/i.test(tidied), `${where}: script in copy`)
  return tidied === '' ? null : tidied
}

function checkedSvg(svg: string, where: string): string {
  assert(svg.startsWith('<svg '), `${where}: icon is not an <svg>`)
  assert(!/<script|<style|<foreignObject|\son\w+=|href=|style=/i.test(svg), `${where}: icon has active content`)
  return svg
}

function readSnapshot(store: Store): Snapshot {
  const snapshot = JSON.parse(readFileSync(join(PAGES_DIR, `${store}.json`), 'utf8')) as Snapshot
  assert(typeof snapshot.origin === 'string', `${store}.json has no origin`)
  assert(typeof snapshot.pages === 'object' && snapshot.pages !== null, `${store}.json has no pages`)
  return snapshot
}

function pageOf(snapshots: Record<Store, Snapshot>, store: Store, handle: string): Page {
  const page = snapshots[store].pages[handle]
  assert(page !== undefined, `no ${store} snapshot of "${handle}": add it to the extractor run`)
  assert(!('error' in page), `${store} snapshot of "${handle}" failed: ${'error' in page ? page.error : ''}`)
  assert(page.unknown.length === 0, `"${handle}" has a section the build does not know: ${JSON.stringify(page.unknown[0])}`)
  return page
}

// --- Media -----------------------------------------------------------------------

/**
 * The brand's gallery. On a phone their theme shows a video as its still
 * frame, to tap; on a desktop it plays the video in place. So each video
 * becomes two rows at the same position: the video for desktop and its
 * poster, as an image, for mobile.
 */
function mediaRowsOfGallery(page: Page, store: Store, options: { tinPhotos: 'keep' | 'omit' }): MediaRow[] {
  const rows: MediaRow[] = []
  let omittedCount = 0
  page.gallery.forEach((item, index) => {
    // Position 0, the brand's packshot, always stays: the product page
    // relies on it being first, and leaves it out when we have our own.
    if (options.tinPhotos === 'omit' && index > 0 && isTinPhoto(item)) {
      omittedCount += 1
      return
    }
    const base = { role: 'gallery' as const, alt: item.alt, width: item.width, height: item.height, sortOrder: index }
    if (item.kind === 'image') {
      rows.push({ ...base, key: `gallery-${index}`, kind: 'image', url: cdnUrl(item.url, store), posterUrl: null, viewport: 'all' })
    } else {
      assert(item.posterUrl !== null, `${page.handle}: video ${index} has no poster`)
      const posterUrl = cdnUrl(item.posterUrl, store)
      rows.push({ ...base, key: `gallery-${index}-video`, kind: 'video', url: cdnUrl(item.url, store), posterUrl, viewport: 'desktop' })
      rows.push({ ...base, key: `gallery-${index}-poster`, kind: 'image', url: posterUrl, posterUrl: null, viewport: 'mobile' })
    }
  })
  // A rename on the brand's side must not quietly bring the tin photos back.
  if (options.tinPhotos === 'omit') assert(omittedCount > 0, `${page.handle}: tinPhotos omitted, but no tin photo was found`)
  return rows
}

/** A photo of the product itself, not of a person or a video. */
function isTinPhoto(item: GalleryItem): boolean {
  if (item.kind !== 'image') return false
  return !/Product-Image-Tiles|ProductHeadshots/.test(fileNameOf(item.url))
}

/**
 * The card hover. Their theme shows it only where a pointer can hover, which
 * is why it is `desktop`: a phone never loads it.
 */
function hoverRow(plan: ProductPlan, own: Page | null, snapshots: Record<Store, Snapshot>): MediaRow | null {
  if (plan.hover.kind === 'none') return null
  let source: Page
  let pattern: RegExp
  if (plan.hover.kind === 'tile') {
    const from = plan.hover.from
    source = from === undefined ? (own as Page) : pageOf(snapshots, plan.store, from)
    pattern = /Product-Image-Tiles/
  } else {
    assert(own !== null, 'a swatch hover needs the product\'s own page')
    source = own
    pattern = /swatch/i
  }
  assert(source !== null && source !== undefined, `hover for ${plan.handle} has no source page`)
  const matches = source.gallery.filter((item) => item.kind === 'image' && pattern.test(fileNameOf(item.url)))
  assert(matches.length === 1, `${source.handle}: expected one ${plan.hover.kind} image, found ${matches.length}`)
  const image = matches[0] as GalleryItem
  return {
    key: 'hover',
    role: 'hover',
    kind: 'image',
    url: cdnUrl(image.url, plan.store),
    posterUrl: null,
    alt: image.alt,
    width: image.width,
    height: image.height,
    viewport: 'desktop',
    sortOrder: 0,
  }
}

function imageRows(images: SnapshotImage[], role: Role, sortOrder: number, store: Store): MediaRow[] {
  return images.map((image) => ({
    key: `${role}-${sortOrder}-${image.viewport}`,
    role,
    kind: 'image' as const,
    url: cdnUrl(image.url, store),
    posterUrl: null,
    alt: image.alt,
    width: image.width,
    height: image.height,
    viewport: image.viewport,
    sortOrder,
  }))
}

/** Before/after pairs: a pair's two images share a sort_order. */
function comparisonRows(page: Page, store: Store): MediaRow[] {
  return page.comparisons.flatMap((pair, index) => {
    assert(pair.before.length > 0, `${page.handle}: comparison ${index} has no before image`)
    assert(pair.after.length > 0, `${page.handle}: comparison ${index} has no after image`)
    return [...imageRows(pair.before, 'before', index, store), ...imageRows(pair.after, 'after', index, store)]
  })
}

// --- Content ---------------------------------------------------------------------

function tabRows(page: Page, skip: ContentKind[]): ContentRow[] {
  const rows: ContentRow[] = []
  page.tabs.forEach((tab, index) => {
    const kind = TAB_KINDS[tab.title.trim().toLowerCase()]
    assert(kind !== undefined, `${page.handle}: unknown tab "${tab.title}"`)
    if (skip.includes(kind)) return
    rows.push({
      kind,
      title: tab.title.trim(),
      bodyHtml: checkedHtml(tab.html, `${page.handle} tab ${tab.title}`),
      iconSvg: null,
      mediaKey: null,
      linkUrl: null,
      sortOrder: index,
    })
  })
  return rows
}

function featureRows(page: Page, icons: Record<string, string>): ContentRow[] {
  return page.features.map((feature, index) => {
    const where = `${page.handle} feature ${index}`
    assert(feature.iconImage === null, `${where}: image icons are not handled`)
    assert(feature.title !== null, `${where}: no title`)
    const svg = feature.iconKey === null ? undefined : icons[feature.iconKey]
    if (feature.iconKey !== null) assert(svg !== undefined, `${where}: unknown icon ${feature.iconKey}`)
    return {
      kind: 'feature' as const,
      title: feature.title,
      bodyHtml: checkedHtml(feature.html, where),
      iconSvg: svg === undefined ? null : checkedSvg(svg, where),
      mediaKey: null,
      linkUrl: null,
      sortOrder: index,
    }
  })
}

function explainerRows(page: Page): ContentRow[] {
  return page.explainers.map((explainer, index) => ({
    kind: 'explainer' as const,
    title: explainer.title,
    bodyHtml: checkedHtml(explainer.html, `${page.handle} explainer`),
    iconSvg: null,
    mediaKey: null,
    linkUrl: null,
    sortOrder: index,
  }))
}

/** "Styled using …" cards: the photo goes to product_media, the words here point at it. */
function styleRows(page: Page, store: Store): { media: MediaRow[]; content: ContentRow[] } {
  const items = page.styles.flatMap((group) => group.items)
  const media: MediaRow[] = []
  const content: ContentRow[] = []
  items.forEach((item, index) => {
    const rows = imageRows(item.images, 'style', index, store)
    media.push(...rows)
    const shown = rows.find((row) => row.viewport !== 'mobile') ?? rows[0]
    content.push({
      kind: 'style',
      title: item.title,
      bodyHtml: checkedHtml(item.html, `${page.handle} style ${index}`),
      iconSvg: null,
      mediaKey: shown === undefined ? null : shown.key,
      linkUrl: item.linkUrl,
      sortOrder: index,
    })
  })
  return { media, content }
}

// --- One product -----------------------------------------------------------------

function buildProduct(slug: string, plan: ProductPlan, snapshots: Record<Store, Snapshot>): PortfolioProduct {
  const own = plan.handle === null ? null : pageOf(snapshots, plan.store, plan.handle)
  const copySource = own ?? (plan.borrow ? pageOf(snapshots, plan.store, plan.borrow.handle) : null)
  assert(copySource !== null, `${slug}: no page and nothing to borrow`)
  const skip = plan.omit?.content ?? []
  const tinPhotos = plan.omit?.tinPhotos === true ? 'omit' : 'keep'
  const icons = snapshots[plan.store].icons

  const styles = styleRows(copySource, plan.store)
  const hover = hoverRow(plan, own, snapshots)
  const media = [
    ...(own === null ? [] : mediaRowsOfGallery(own, plan.store, { tinPhotos })),
    ...(hover === null ? [] : [hover]),
    ...comparisonRows(copySource, plan.store),
    ...styles.media,
  ]
  const content = [
    ...tabRows(copySource, skip),
    ...explainerRows(copySource),
    ...featureRows(copySource, icons),
    ...styles.content,
  ]

  const keys = new Set(media.map((row) => row.key))
  assert(keys.size === media.length, `${slug}: two media rows share a key`)
  for (const row of content) {
    if (row.mediaKey !== null) assert(keys.has(row.mediaKey), `${slug}: content points at missing media ${row.mediaKey}`)
  }
  return {
    slug,
    sourceUrl: copySource.sourceUrl,
    brandTitle: copySource.title,
    shopifyId: own === null ? null : own.shopifyId,
    media,
    content,
  }
}

// --- URL check -------------------------------------------------------------------

async function urlAnswers(url: string): Promise<number> {
  let status = 0
  for (let attempt = 1; attempt <= URL_CHECK_ATTEMPTS_MAX; attempt += 1) {
    try {
      const response = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(URL_CHECK_TIMEOUT_MS) })
      status = response.status
      if (status === 200) return status
      if (status === 404) return status
    } catch (error) {
      status = -1
      if (attempt === URL_CHECK_ATTEMPTS_MAX) console.warn(`  ${url}: ${(error as Error).message}`)
    }
  }
  return status
}

/** Every URL we will hotlink must answer now; a dead one is the brand's re-upload, caught at build time. */
async function checkUrls(products: PortfolioProduct[]): Promise<void> {
  const urls = [...new Set(products.flatMap((p) => p.media.flatMap((m) => [m.url, ...(m.posterUrl ? [m.posterUrl] : [])])))]
  assert(urls.length <= URL_COUNT_MAX, `${urls.length} URLs is more than ${URL_COUNT_MAX}`)
  const failures: string[] = []
  let next = 0
  async function worker(): Promise<void> {
    while (next < urls.length) {
      const url = urls[next] as string
      next += 1
      const status = await urlAnswers(url)
      if (status !== 200) failures.push(`${status} ${url}`)
    }
  }
  await Promise.all(Array.from({ length: URL_CHECK_CONCURRENCY }, worker))
  assert(failures.length === 0, `${failures.length} of ${urls.length} URLs did not answer 200:\n${failures.join('\n')}`)
  console.log(`portfolio:build: all ${urls.length} URLs answer 200`)
}

// --- Entry ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const offline = process.argv.includes('--offline')
  const snapshots: Record<Store, Snapshot> = { us: readSnapshot('us'), au: readSnapshot('au') }

  const products = Object.entries(PLAN)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([slug, plan]) => buildProduct(slug, plan, snapshots))

  if (offline) console.warn('portfolio:build: --offline, URLs not checked')
  else await checkUrls(products)

  const portfolio = {
    $comment: 'Generated by `npm run portfolio:build` from scripts/brand-portfolio/pages/. Do not edit; import with `npm run portfolio:import`.',
    sources: {
      us: { origin: snapshots.us.origin, extractedAt: snapshots.us.extractedAt },
      au: { origin: snapshots.au.origin, extractedAt: snapshots.au.extractedAt },
    },
    unmatched: UNMATCHED,
    products,
  }
  mkdirSync(dirname(OUTPUT_PATH), { recursive: true })
  writeFileSync(OUTPUT_PATH, `${JSON.stringify(portfolio, null, 2)}\n`)

  const mediaCount = products.reduce((sum, p) => sum + p.media.length, 0)
  const contentCount = products.reduce((sum, p) => sum + p.content.length, 0)
  console.log(`portfolio:build: ${products.length} products, ${mediaCount} media rows, ${contentCount} content rows`)
  console.log(`portfolio:build: wrote ${OUTPUT_PATH.slice(ROOT.length + 1)}`)
}

await main()
