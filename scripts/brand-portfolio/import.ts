/**
 * Loads data/product-portfolio.json into product_media and product_content.
 *
 *   npm run portfolio:import               local D1
 *   npm run portfolio:import -- --staging  staging D1
 *   npm run portfolio:import -- --remote   production D1
 *
 * Each product in the file has its rows replaced: deleted, then inserted
 * again, in one SQL file. Running it twice gives the same result, which is
 * also the fix if a run stops partway; the read-back at the end says so. Products
 * the database has but the file does not are left alone, and slugs in the
 * file the database lacks are reported and skipped, so a staging database
 * with fewer products still takes the rest.
 *
 * It never touches product_images, which the admin owns.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { type D1Target, d1Execute, d1ExecuteFile, literal } from '../lib/wrangler-d1'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const PORTFOLIO_PATH = join(ROOT, 'data', 'product-portfolio.json')

const PRODUCT_COUNT_MAX = 500
const MEDIA_PER_PRODUCT_MAX = 100
const CONTENT_PER_PRODUCT_MAX = 100

const ROLES = ['gallery', 'hover', 'before', 'after', 'style'] as const
const MEDIA_KINDS = ['image', 'video'] as const
const VIEWPORTS = ['all', 'mobile', 'desktop'] as const
const CONTENT_KINDS = ['description', 'details', 'how_to_use', 'ingredients', 'explainer', 'feature', 'style'] as const

type MediaRow = {
  key: string
  role: (typeof ROLES)[number]
  kind: (typeof MEDIA_KINDS)[number]
  url: string
  posterUrl: string | null
  alt: string | null
  width: number | null
  height: number | null
  viewport: (typeof VIEWPORTS)[number]
  sortOrder: number
}
type ContentRow = {
  kind: (typeof CONTENT_KINDS)[number]
  title: string | null
  bodyHtml: string | null
  iconSvg: string | null
  mediaKey: string | null
  linkUrl: string | null
  sortOrder: number
}
type PortfolioProduct = { slug: string; sourceUrl: string; media: MediaRow[]; content: ContentRow[] }

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`portfolio:import: ${message}`)
}

function targetOf(args: string[]): D1Target {
  const staging = args.includes('--staging')
  const remote = args.includes('--remote')
  assert(!(staging && remote), 'pass --staging or --remote, not both')
  if (staging) return 'staging'
  if (remote) return 'production'
  return 'local'
}

function sqlValue(value: string | number | null): string {
  if (value === null) return 'null'
  if (typeof value === 'number') {
    assert(Number.isSafeInteger(value), `${value} is not a whole number`)
    return String(value)
  }
  return literal(value)
}

function isHttpsUrl(value: string): boolean {
  return new URL(value).protocol === 'https:'
}

/** The file is generated, but it is also the last thing between hand edits and the database. */
function checkProduct(product: PortfolioProduct): void {
  const where = product.slug
  assert(/^[a-z0-9-]+$/.test(product.slug), `bad slug "${product.slug}"`)
  assert(isHttpsUrl(product.sourceUrl), `${where}: sourceUrl is not https`)
  assert(product.media.length <= MEDIA_PER_PRODUCT_MAX, `${where}: more than ${MEDIA_PER_PRODUCT_MAX} media rows`)
  assert(product.content.length <= CONTENT_PER_PRODUCT_MAX, `${where}: more than ${CONTENT_PER_PRODUCT_MAX} content rows`)

  const keys = new Set<string>()
  for (const media of product.media) {
    assert(!keys.has(media.key), `${where}: media key ${media.key} twice`)
    keys.add(media.key)
    assert(ROLES.includes(media.role), `${where}: role ${media.role}`)
    assert(MEDIA_KINDS.includes(media.kind), `${where}: kind ${media.kind}`)
    assert(VIEWPORTS.includes(media.viewport), `${where}: viewport ${media.viewport}`)
    assert(isHttpsUrl(media.url), `${where}: ${media.url} is not https`)
    if (media.kind === 'image') assert(media.posterUrl === null, `${where}: image ${media.key} has a poster`)
    if (media.kind === 'video') assert(media.posterUrl !== null, `${where}: video ${media.key} has no poster`)
  }
  assert(product.media.filter((media) => media.role === 'hover').length <= 1, `${where}: more than one hover`)

  for (const content of product.content) {
    assert(CONTENT_KINDS.includes(content.kind), `${where}: content kind ${content.kind}`)
    if (content.mediaKey !== null) assert(keys.has(content.mediaKey), `${where}: content points at missing ${content.mediaKey}`)
    if (content.linkUrl !== null) assert(isHttpsUrl(content.linkUrl), `${where}: link ${content.linkUrl} is not https`)
  }
}

/** The statements that replace one product's rows. Ids are made here so content can point at its media. */
function statementsOf(product: PortfolioProduct, productId: string): string[] {
  const product_id = literal(productId)
  const source = literal(product.sourceUrl)
  const idByKey = new Map(product.media.map((media) => [media.key, crypto.randomUUID()]))
  const statements = [
    // Content first: it points at media.
    `delete from product_content where product_id = ${product_id};`,
    `delete from product_media where product_id = ${product_id};`,
  ]
  for (const media of product.media) {
    const values = [
      idByKey.get(media.key) ?? null, productId, media.role, media.kind, media.url, media.posterUrl, media.alt,
      media.width, media.height, media.viewport, media.sortOrder,
    ].map(sqlValue)
    statements.push(
      `insert into product_media (id, product_id, role, kind, url, poster_url, alt, width, height, viewport, sort_order, source_url) values (${values.join(', ')}, ${source});`,
    )
  }
  for (const content of product.content) {
    const mediaId = content.mediaKey === null ? null : (idByKey.get(content.mediaKey) ?? null)
    const values = [
      crypto.randomUUID(), productId, content.kind, 'en', content.title, content.bodyHtml, content.iconSvg,
      mediaId, content.linkUrl, content.sortOrder,
    ].map(sqlValue)
    statements.push(
      `insert into product_content (id, product_id, kind, locale, title, body_html, icon_svg, media_id, link_url, sort_order, source_url) values (${values.join(', ')}, ${source});`,
    )
  }
  return statements
}

function countsBySlug(target: D1Target, table: 'product_media' | 'product_content'): Map<string, number> {
  const rows = d1Execute(
    `select p.slug as slug, count(t.id) as n from products p join ${table} t on t.product_id = p.id group by p.slug`,
    { target },
  )
  return new Map(rows.map((row) => [String(row.slug), Number(row.n)]))
}

function main(): void {
  const target = targetOf(process.argv.slice(2))
  const portfolio = JSON.parse(readFileSync(PORTFOLIO_PATH, 'utf8')) as { products: PortfolioProduct[] }
  assert(Array.isArray(portfolio.products), 'the file has no products list')
  assert(portfolio.products.length <= PRODUCT_COUNT_MAX, `more than ${PRODUCT_COUNT_MAX} products`)
  for (const product of portfolio.products) checkProduct(product)

  const idBySlug = new Map(
    d1Execute('select id, slug from products', { target }).map((row) => [String(row.slug), String(row.id)]),
  )
  const matched = portfolio.products.filter((product) => idBySlug.has(product.slug))
  const missing = portfolio.products.filter((product) => !idBySlug.has(product.slug)).map((product) => product.slug)
  if (missing.length > 0) console.warn(`portfolio:import: not in the ${target} database, skipped: ${missing.join(', ')}`)
  assert(matched.length > 0, `no product in the file is in the ${target} database`)

  const statements = matched.flatMap((product) => statementsOf(product, idBySlug.get(product.slug) as string))
  const directory = mkdtempSync(join(tmpdir(), 'portfolio-import-'))
  try {
    const path = join(directory, 'import.sql')
    writeFileSync(path, `${statements.join('\n')}\n`)
    d1ExecuteFile(path, { target })
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }

  // Read back what landed, so a partial write cannot pass as done.
  const media = countsBySlug(target, 'product_media')
  const content = countsBySlug(target, 'product_content')
  for (const product of matched) {
    assert((media.get(product.slug) ?? 0) === product.media.length, `${product.slug}: media rows in the database differ from the file`)
    assert((content.get(product.slug) ?? 0) === product.content.length, `${product.slug}: content rows in the database differ from the file`)
  }
  const mediaCount = matched.reduce((sum, product) => sum + product.media.length, 0)
  const contentCount = matched.reduce((sum, product) => sum + product.content.length, 0)
  console.log(`portfolio:import: ${matched.length} products, ${mediaCount} media and ${contentCount} content rows in the ${target} database`)
}

main()
