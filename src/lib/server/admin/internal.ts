import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  lte,
  notInArray,
  sql,
} from 'drizzle-orm'
import { db } from '~/db'
import { atomic, changed, exists, guard, insertRows } from '~/db/atomic'
import { D1_BOUND_PARAMETERS_MAX } from '~/db/limits'
import { assert } from '~/lib/assert'
import { isGuardFailure } from '../api/db-errors'
import {
  inventoryLedger,
  orderItems,
  orders,
  payments,
  productComparisons,
  productContent,
  productImages,
  productVariants,
  products,
  categories,
  appointments,
  type OrderStatus,
  type ProductContentLocale,
  type ProductImageKind,
} from '~/db/schema'
import { assertAdminSession } from './auth-internal'
import { slugify } from '~/lib/slugify'
import { sumMungu } from '~/lib/money'
import { sizeSuffix } from '~/lib/product-name'
import { MAX_CART_LINES } from '../cart/pricing'
import { INVOICE_LINES_MAX } from './invoice-lines'

/**
 * Server-only admin internals. Never imported from a route — see
 * lib/server/cart/internal.ts for why that boundary matters.
 */

/**
 * Every admin read and write goes through this first.
 *
 * The /admin layout guard runs in beforeLoad, but a server function is a public
 * HTTP endpoint: anyone can call it directly with the right payload, layout or
 * no layout. Route guards decide what renders; this decides what is allowed.
 */
export async function assertAdmin(): Promise<{ id: string }> {
  return assertAdminSession()
}

/** Statuses whose revenue counts as real. */
const EARNING = ['paid', 'processing', 'shipped', 'delivered'] as const

/** Orders/month the shop is aiming at. Drives the goal card's progress bar. */
const MONTHLY_ORDER_GOAL = Number(process.env.MONTHLY_ORDER_GOAL ?? 100)
// Checked at startup, so a typo in the variable fails the deploy rather than
// drawing NaN on the dashboard.
assert(Number.isInteger(MONTHLY_ORDER_GOAL), 'MONTHLY_ORDER_GOAL must be a whole number')
assert(MONTHLY_ORDER_GOAL > 0, 'MONTHLY_ORDER_GOAL must be positive')

/** Most rows one Excel export may hold; past it, narrow the filter. */
export const ORDER_EXPORT_ROWS_MAX = 10_000

/** Slug candidates tried for a split product: base, base-2 … base-N. */
const SLUG_CANDIDATES_MAX = 50

/**
 * Caps on the admin lists that load whole, with no pagination. Far above what
 * the shop holds; past one, the page fails with a clear error instead of
 * quietly truncating or loading an unbounded result into the Worker.
 */
const PRODUCT_LIST_ROWS_MAX = 2_000
const VARIANT_LIST_ROWS_MAX = 5_000
const CATEGORY_LIST_ROWS_MAX = 500

/** Per product. Gallery items are capped at 24 on save. */
const PRODUCT_VARIANTS_MAX = 500
const PRODUCT_IMAGES_MAX = 100
const PORTFOLIO_ROWS_MAX = 200

/** Both ways an order gets lines are capped: the cart and the admin invoice. */
const ORDER_ITEMS_MAX = Math.max(MAX_CART_LINES, INVOICE_LINES_MAX)

const ORDERS_PAGE_SIZE_DEFAULT = 50
const ORDERS_PAGE_SIZE_MAX = 100

/** The longest month; bounds the dashboard's per-day series. */
const MONTH_DAYS_MAX = 31

/**
 * Throws once a whole-list read comes back past its cap. Queries ask for one
 * row more than the cap, so "exactly the cap" and "more than fits" differ.
 * An operating error, not an assertion: the data grew, the code is not wrong.
 */
function enforceListCap<Row>(rows: Row[], rowsMax: number, listName: string): Row[] {
  if (rows.length > rowsMax) {
    throw new Error(`${listName}: ${rowsMax}-аас олон мөр байна. Жагсаалтыг хуудаслах шаардлагатай`)
  }
  return rows
}

/**
 * Turns sparse `YYYY-MM-DD -> value` rows into one entry per day, from the
 * first of the month up to `now`. `now` is the same instant monthStart was
 * taken from, so a request that straddles midnight on the last of the month
 * still draws one month, not 32 days.
 */
function fillDays(
  rows: Array<{ day: string; value: number }>,
  range: { monthStart: Date; now: Date },
): number[] {
  assert(range.monthStart.getUTCDate() === 1, 'the series starts on the first of a month')
  assert(range.monthStart <= range.now, 'the month has started')

  const valueByDay = new Map(rows.map((row) => [row.day.slice(0, 10), row.value]))
  const days: number[] = []

  const cursor = new Date(range.monthStart)
  while (cursor <= range.now) {
    assert(days.length < MONTH_DAYS_MAX, 'a month has at most 31 days')
    days.push(valueByDay.get(cursor.toISOString().slice(0, 10)) ?? 0)
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  }

  assert(days.length > 0, 'the series includes today')
  return days
}

/**
 * The UTC calendar day of a timestamp column, as 'YYYY-MM-DD' — the buckets
 * the dashboard's month (also UTC, see monthStart) is counted in. Columns hold
 * epoch milliseconds; strftime wants seconds.
 */
function utcDay(column: typeof orders.createdAt) {
  return sql<string>`strftime('%Y-%m-%d', ${column} / 1000, 'unixepoch')`
}

/**
 * `orders.id` with its table name spelled out. Drizzle prints the columns of
 * a single-table select bare, so inside a correlated subquery a bare "id"
 * resolves to the subquery's own table (order_items.id) and matches nothing.
 */
const outerOrderId = sql`${orders}.${sql.identifier(orders.id.name)}`

/**
 * Every dashboard read, built here and run as one D1 batch: one round trip
 * to the database instead of nine.
 */
function dashboardQueries(monthStart: Date) {
  const earnedThisMonth = and(inArray(orders.status, EARNING), gte(orders.createdAt, monthStart))
  const revenueSum = sql<number>`coalesce(sum(${orders.total}), 0)`
  /**
   * "Customers" counts distinct phone numbers, not user accounts — checkout is
   * guest-only, so orders carry no user_id. Phone is the closest thing to a
   * stable identity we actually collect.
   */
  const distinctPhones = sql<number>`count(distinct ${orders.contactPhone})`

  return [
    db.select({ total: revenueSum, orders: count(orders.id) }).from(orders).where(earnedThisMonth),
    /** Daily revenue, for the bar sparkline on the sales card. */
    db.select({ day: utcDay(orders.createdAt), value: revenueSum }).from(orders).where(earnedThisMonth).groupBy(utcDay(orders.createdAt)),
    db.select({ n: distinctPhones }).from(orders).where(earnedThisMonth),
    db.select({ day: utcDay(orders.createdAt), value: distinctPhones }).from(orders).where(earnedThisMonth).groupBy(utcDay(orders.createdAt)),
    db.select({ n: count(orders.id) }).from(orders).where(eq(orders.status, 'pending_payment')),
    db.select({ n: count(orders.id) }).from(orders).where(inArray(orders.status, ['paid', 'processing'])),
    recentOrdersQuery(),
    /** Stock that will run out first — the thing a shop actually needs to see. */
    db
      .select({
        sku: productVariants.sku,
        size: productVariants.size,
        stockQty: productVariants.stockQty,
        name: products.nameMn,
        slug: products.slug,
      })
      .from(productVariants)
      .innerJoin(products, eq(products.id, productVariants.productId))
      .where(eq(productVariants.isActive, true))
      .orderBy(asc(productVariants.stockQty))
      .limit(8),
    db
      .select({
        name: orderItems.nameSnapshot,
        units: sql<number>`sum(${orderItems.qty})`,
        revenue: sql<number>`sum(${orderItems.unitPrice} * ${orderItems.qty})`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(earnedThisMonth)
      .groupBy(orderItems.nameSnapshot)
      .orderBy(desc(sql`sum(${orderItems.qty})`))
      .limit(5),
  ] as const
}

/** The five newest orders, for the dashboard's recent-orders table. */
function recentOrdersQuery() {
  return db
    .select({
      orderNo: orders.orderNo,
      status: orders.status,
      total: orders.total,
      createdAt: orders.createdAt,
      address: orders.shippingAddressSnapshot,
      // The frame's "Item" column shows what was bought, not the order
      // number: the first line entered (rowid order; the ids are random).
      item: sql<string | null>`(
        select ${orderItems.nameSnapshot}
        from ${orderItems}
        where ${orderItems.orderId} = ${outerOrderId}
        order by ${orderItems}.rowid
        limit 1
      )`,
      lines: sql<number>`(
        select count(*) from ${orderItems}
        where ${orderItems.orderId} = ${outerOrderId}
      )`,
    })
    .from(orders)
    .orderBy(desc(orders.createdAt))
    .limit(5)
}

/** Rows per bookings card on the dashboard. */
const DASHBOARD_BOOKINGS_MAX = 5

const bookingRow = {
  id: appointments.id,
  bookingNo: appointments.bookingNo,
  status: appointments.status,
  source: appointments.source,
  startsAt: appointments.startsAt,
  endsAt: appointments.endsAt,
  customerName: appointments.customerName,
  customerPhone: appointments.customerPhone,
  serviceName: appointments.serviceName,
  createdAt: appointments.createdAt,
}

/**
 * The dashboard's two booking lists. Upcoming: booked and not yet over (one
 * in the chair counts), soonest first. Latest: the newest bookings made,
 * booked or cancelled since; unpaid holds aren't bookings yet, and the
 * bookings page shows them on their own.
 */
function dashboardBookings(now: Date) {
  return Promise.all([
    db
      .select(bookingRow)
      .from(appointments)
      .where(and(eq(appointments.status, 'booked'), gt(appointments.endsAt, now)))
      .orderBy(asc(appointments.startsAt))
      .limit(DASHBOARD_BOOKINGS_MAX),
    db
      .select(bookingRow)
      .from(appointments)
      .where(inArray(appointments.status, ['booked', 'cancelled']))
      .orderBy(desc(appointments.createdAt))
      .limit(DASHBOARD_BOOKINGS_MAX),
  ]).then(([upcoming, latest]) => ({ upcoming, latest }))
}

export async function dashboard() {
  await assertAdmin()

  const now = new Date()
  const monthStart = new Date(now)
  monthStart.setUTCDate(1)
  monthStart.setUTCHours(0, 0, 0, 0)
  const range = { monthStart, now }

  const [[[revenue], salesByDay, [customers], customersByDay, [pending], [toFulfil], recent, lowStock, best], bookings] =
    await Promise.all([db.batch(dashboardQueries(monthStart)), dashboardBookings(now)])

  const bestRows = best.map((row) => ({ ...row, revenue: Number(row.revenue) }))
  const ordersThisMonth = revenue?.orders ?? 0

  return {
    revenueThisMonth: Number(revenue?.total ?? 0),
    ordersThisMonth,
    salesSeries: fillDays(
      salesByDay.map((row) => ({ day: row.day, value: Number(row.value) })),
      range,
    ),

    customersThisMonth: customers?.n ?? 0,
    customerSeries: fillDays(customersByDay, range),

    orderGoal: MONTHLY_ORDER_GOAL,
    ordersLeft: Math.max(MONTHLY_ORDER_GOAL - ordersThisMonth, 0),

    pendingPayment: pending?.n ?? 0,
    toFulfil: toFulfil?.n ?? 0,

    recent,
    lowStock,
    best: bestRows,
    upcomingBookings: bookings.upcoming,
    latestBookings: bookings.latest,
    // Mungu, summed with the integer and overflow checks money needs.
    bestTotal: sumMungu(bestRows.map((row) => row.revenue)),
  }
}

export interface OrdersFilter {
  status?: string
  /** Inclusive, as a 'YYYY-MM-DD' date — the admin picks a day, not a
   * timestamp. */
  dateFrom?: string
  dateTo?: string
}

/**
 * Checkouts nobody paid for. Kept out of the default view: a rate-limited
 * public endpoint still mints one of these for every abandoned or junk
 * attempt, and a list where real orders have to be picked out from among them
 * is a list the shop stops reading. `pending_payment` is that same junk before
 * it has timed out, so it's hidden as well and has no chip of its own.
 */
const ABANDONED = ['expired', 'cancelled', 'pending_payment'] as const

/**
 * Runs on orders_status_created_at_idx when a status is given — the common
 * case, since the order list defaults to a status chip. A date-only filter
 * with no status falls back to a plain scan, which is fine at the order
 * volumes this shop sees; worth a dedicated index only if that stops holding.
 */
function ordersWhereClause(filter: OrdersFilter) {
  const clauses = []
  if (filter.status && filter.status !== 'all') {
    // Not checked against the enum: an unknown status (a stale link) simply
    // matches no orders, which is what the list should show for it.
    clauses.push(eq(orders.status, filter.status as OrderStatus))
  } else {
    // Reachable through their own status chips, just not mixed into "all".
    clauses.push(notInArray(orders.status, [...ABANDONED]))
  }
  if (filter.dateFrom) {
    clauses.push(gte(orders.createdAt, new Date(`${filter.dateFrom}T00:00:00.000Z`)))
  }
  if (filter.dateTo) {
    clauses.push(lte(orders.createdAt, new Date(`${filter.dateTo}T23:59:59.999Z`)))
  }
  // The status clause is always present, so the list is never empty.
  assert(clauses.length > 0, 'the orders filter always has a status clause')
  return and(...clauses)
}

function ordersQuery(where: ReturnType<typeof ordersWhereClause>) {
  return db
    .select({
      orderNo: orders.orderNo,
      status: orders.status,
      total: orders.total,
      createdAt: orders.createdAt,
      phone: orders.contactPhone,
      address: orders.shippingAddressSnapshot,
      // Join + aggregate rather than a correlated subquery, which needs its
      // outer column spelled out to work at all (see outerOrderId).
      items: sql<number>`coalesce(sum(${orderItems.qty}), 0)`,
    })
    .from(orders)
    .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
    .where(where)
    // The primary key alone: every other selected column depends on it.
    .groupBy(orders.id)
    .orderBy(desc(orders.createdAt))
}

export async function listOrders(
  filter: OrdersFilter & { page?: number; pageSize?: number },
) {
  await assertAdmin()

  // getOrdersInput has already range-checked both; these are the defaults.
  const page = filter.page ?? 1
  const pageSize = Math.min(filter.pageSize ?? ORDERS_PAGE_SIZE_DEFAULT, ORDERS_PAGE_SIZE_MAX)
  assert(Number.isInteger(page), 'page is a whole number')
  assert(page >= 1, 'pages count from 1')
  assert(Number.isInteger(pageSize), 'pageSize is a whole number')
  assert(pageSize >= 1, 'a page holds at least one row')
  const offset = (page - 1) * pageSize
  assert(Number.isSafeInteger(offset), 'the page offset is a safe integer')

  const where = ordersWhereClause(filter)

  // One batch for the page and the count it paginates against: a single
  // round trip, and both read the same snapshot, so they cannot disagree.
  const [rows, [totalRow]] = await db.batch([
    ordersQuery(where).limit(pageSize).offset(offset),
    db.select({ value: count(orders.id) }).from(orders).where(where),
  ])
  assert(rows.length <= pageSize, 'the page holds at most pageSize rows')
  assert(totalRow !== undefined, 'count() always returns a row')

  return { rows, total: totalRow.value, page, pageSize }
}

/**
 * Every order matching the filter, unpaginated — backs the Excel export,
 * which has to cover everything the admin filtered to, not just the page
 * they're currently looking at.
 */
export async function listOrdersForExport(filter: OrdersFilter) {
  await assertAdmin()
  // One row past the cap, to tell "exactly the cap" from "more than fits".
  const rows = await ordersQuery(ordersWhereClause(filter)).limit(ORDER_EXPORT_ROWS_MAX + 1)
  if (rows.length > ORDER_EXPORT_ROWS_MAX) {
    throw new Error(`Нэг удаад ${ORDER_EXPORT_ROWS_MAX}-аас олон захиалга татах боломжгүй. Шүүлтүүрээ нарийсгана уу`)
  }
  return rows
}

export async function orderDetail(orderNo: string) {
  await assertAdmin()
  assert(orderNo.length > 0, 'an order is looked up by its number')

  const [order] = await db
    .select({
      id: orders.id,
      orderNo: orders.orderNo,
      status: orders.status,
      subtotal: orders.subtotal,
      shippingFee: orders.shippingFee,
      total: orders.total,
      contactPhone: orders.contactPhone,
      note: orders.note,
      address: orders.shippingAddressSnapshot,
      createdAt: orders.createdAt,
    })
    .from(orders)
    .where(eq(orders.orderNo, orderNo))
    .limit(1)

  if (!order) return null

  // The lines and the payment in one round trip.
  const [items, [payment]] = await db.batch([
    db
      .select({
        name: orderItems.nameSnapshot,
        sku: orderItems.skuSnapshot,
        unitPrice: orderItems.unitPrice,
        qty: orderItems.qty,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      // Insertion order, i.e. the order the lines were entered in. The ids
      // are random UUIDs, so ordering by them shuffled the lines.
      .orderBy(asc(sql`${orderItems}.rowid`))
      .limit(ORDER_ITEMS_MAX + 1),
    db
      .select({
        status: payments.status,
        provider: payments.provider,
        invoiceId: payments.invoiceId,
        paymentId: payments.paymentId,
        amount: payments.amount,
        paidAt: payments.paidAt,
      })
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .limit(1),
  ])
  assert(items.length <= ORDER_ITEMS_MAX, 'an order holds at most ORDER_ITEMS_MAX lines')

  const { id: _id, ...head } = order
  return { ...head, items, payment: payment ?? null }
}

export async function listProducts() {
  await assertAdmin()

  const rows = await db
    .select({
      slug: products.slug,
      name: products.nameMn,
      status: products.status,
      category: categories.nameMn,
      variants: sql<number>`count(${productVariants.id})`,
      stock: sql<number>`coalesce(sum(${productVariants.stockQty}), 0)`,
      minPrice: sql<number>`coalesce(min(${productVariants.price}), 0)`,
    })
    .from(products)
    .leftJoin(productVariants, eq(productVariants.productId, products.id))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    // The primary key alone: every other selected column depends on it.
    .groupBy(products.id)
    .orderBy(asc(products.nameMn))
    .limit(PRODUCT_LIST_ROWS_MAX + 1)

  enforceListCap(rows, PRODUCT_LIST_ROWS_MAX, 'Бүтээгдэхүүн')
  return rows.map((row) => ({ ...row, minPrice: Number(row.minPrice) }))
}

export async function productDetail(slug: string) {
  await assertAdmin()
  assert(slug.length > 0, 'a product is looked up by its slug')

  const [product] = await db
    .select({
      id: products.id,
      slug: products.slug,
      nameMn: products.nameMn,
      nameEn: products.nameEn,
      descriptionMn: products.descriptionMn,
      categoryId: products.categoryId,
      status: products.status,
      brandLine: products.brandLine,
      hoverImageUrl: products.hoverImageUrl,
    })
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1)

  if (!product) return null

  // The variants, images and portfolio rows in one round trip.
  const [variants, images, contentRows, comparisonRows] = await db.batch([
    db
      .select({
        id: productVariants.id,
        sku: productVariants.sku,
        size: productVariants.size,
        price: productVariants.price,
        stockQty: productVariants.stockQty,
        isActive: productVariants.isActive,
      })
      .from(productVariants)
      .where(eq(productVariants.productId, product.id))
      .orderBy(asc(productVariants.price))
      .limit(PRODUCT_VARIANTS_MAX + 1),
    db
      .select({
        kind: productImages.kind,
        url: productImages.url,
        posterUrl: productImages.posterUrl,
        alt: productImages.alt,
      })
      .from(productImages)
      .where(eq(productImages.productId, product.id))
      .orderBy(asc(productImages.sortOrder))
      .limit(PRODUCT_IMAGES_MAX + 1),
    db
      .select({
        kind: productContent.kind,
        locale: productContent.locale,
        title: productContent.title,
        bodyHtml: productContent.bodyHtml,
        iconSvg: productContent.iconSvg,
        imageUrl: productContent.imageUrl,
        linkUrl: productContent.linkUrl,
        sortOrder: productContent.sortOrder,
      })
      .from(productContent)
      .where(eq(productContent.productId, product.id))
      .orderBy(asc(productContent.sortOrder))
      .limit(PORTFOLIO_ROWS_MAX + 1),
    db
      .select({
        beforeUrl: productComparisons.beforeUrl,
        afterUrl: productComparisons.afterUrl,
        alt: productComparisons.alt,
      })
      .from(productComparisons)
      .where(eq(productComparisons.productId, product.id))
      .orderBy(asc(productComparisons.sortOrder))
      .limit(PORTFOLIO_ROWS_MAX + 1),
  ])
  enforceListCap(variants, PRODUCT_VARIANTS_MAX, 'Хувилбар')
  enforceListCap(images, PRODUCT_IMAGES_MAX, 'Зураг')
  enforceListCap(contentRows, PORTFOLIO_ROWS_MAX, 'Агуулга')
  enforceListCap(comparisonRows, PORTFOLIO_ROWS_MAX, 'Харьцуулалт')

  const { id: _id, ...rest } = product
  return {
    ...rest,
    variants,
    images,
    portfolio: groupPortfolioRows(contentRows, comparisonRows),
  }
}

export type AdminTabKind = 'details' | 'how_to_use' | 'ingredients' | 'description'

export interface AdminPortfolioData {
  tabs: Array<{ kind: AdminTabKind; locale: ProductContentLocale; bodyHtml: string }>
  explainers: Array<{ locale: ProductContentLocale; title: string | null; bodyHtml: string | null }>
  features: Array<{ locale: ProductContentLocale; title: string | null; bodyHtml: string | null; iconSvg: string | null }>
  styles: Array<{
    locale: ProductContentLocale
    title: string | null
    bodyHtml: string | null
    imageUrl: string | null
    linkUrl: string | null
  }>
  comparisons: Array<{ beforeUrl: string; afterUrl: string; alt: string | null }>
}

const ADMIN_TAB_KINDS = new Set<string>(['details', 'how_to_use', 'ingredients', 'description'])

function groupPortfolioRows(
  contentRows: Array<{
    kind: string
    locale: ProductContentLocale
    title: string | null
    bodyHtml: string | null
    iconSvg: string | null
    imageUrl: string | null
    linkUrl: string | null
  }>,
  comparisonRows: Array<{ beforeUrl: string; afterUrl: string; alt: string | null }>,
): AdminPortfolioData {
  const tabs: AdminPortfolioData['tabs'] = []
  const explainers: AdminPortfolioData['explainers'] = []
  const features: AdminPortfolioData['features'] = []
  const styles: AdminPortfolioData['styles'] = []

  for (const row of contentRows) {
    if (ADMIN_TAB_KINDS.has(row.kind)) {
      tabs.push({ kind: row.kind as AdminTabKind, locale: row.locale, bodyHtml: row.bodyHtml ?? '' })
    } else if (row.kind === 'explainer') {
      explainers.push({ locale: row.locale, title: row.title, bodyHtml: row.bodyHtml })
    } else if (row.kind === 'feature') {
      features.push({ locale: row.locale, title: row.title, bodyHtml: row.bodyHtml, iconSvg: row.iconSvg })
    } else if (row.kind === 'style') {
      styles.push({
        locale: row.locale,
        title: row.title,
        bodyHtml: row.bodyHtml,
        imageUrl: row.imageUrl,
        linkUrl: row.linkUrl,
      })
    }
  }

  return { tabs, explainers, features, styles, comparisons: comparisonRows }
}

/**
 * Every variant in the shop, flattened for the stock-receipt picker. Inactive
 * ones are included: restocking is usually how a variant comes back on sale.
 */
export async function listVariants() {
  await assertAdmin()

  const rows = await db
    .select({
      id: productVariants.id,
      sku: productVariants.sku,
      size: productVariants.size,
      price: productVariants.price,
      stockQty: productVariants.stockQty,
      isActive: productVariants.isActive,
      productName: products.nameMn,
      productSlug: products.slug,
    })
    .from(productVariants)
    .innerJoin(products, eq(products.id, productVariants.productId))
    .orderBy(asc(products.nameMn), asc(productVariants.price))
    .limit(VARIANT_LIST_ROWS_MAX + 1)

  return enforceListCap(rows, VARIANT_LIST_ROWS_MAX, 'Хувилбар')
}

export async function categoryOptions() {
  await assertAdmin()

  const rows = await db
    .select({ id: categories.id, nameMn: categories.nameMn })
    .from(categories)
    .orderBy(asc(categories.sortOrder))
    .limit(CATEGORY_LIST_ROWS_MAX + 1)

  return enforceListCap(rows, CATEGORY_LIST_ROWS_MAX, 'Ангилал')
}

/**
 * Categories with how many products sit in each — one query with a join and
 * a group-by, not a count-per-category loop. The join runs on
 * products_category_id_idx.
 */
export async function listCategories() {
  await assertAdmin()

  const rows = await db
    .select({
      id: categories.id,
      slug: categories.slug,
      nameMn: categories.nameMn,
      nameEn: categories.nameEn,
      sortOrder: categories.sortOrder,
      productCount: count(products.id),
    })
    .from(categories)
    .leftJoin(products, eq(products.categoryId, categories.id))
    .groupBy(categories.id)
    .orderBy(asc(categories.sortOrder))
    .limit(CATEGORY_LIST_ROWS_MAX + 1)

  return enforceListCap(rows, CATEGORY_LIST_ROWS_MAX, 'Ангилал')
}

export interface NewCategoryInput {
  slug: string
  nameMn: string
  nameEn: string
  sortOrder: number
}

export async function insertCategory(input: NewCategoryInput) {
  await assertAdmin()

  const [created] = await db
    .insert(categories)
    .values({
      slug: input.slug,
      nameMn: input.nameMn,
      nameEn: input.nameEn,
      sortOrder: input.sortOrder,
    })
    .returning({ id: categories.id })

  if (!created) throw new Error('Ангилал үүсгэж чадсангүй')
  return { id: created.id }
}

/**
 * Renames a category in both languages. The slug is deliberately left alone —
 * it is what storefront links and the nav filter are built on, so changing it
 * stays a delete-and-recreate decision.
 */
export async function updateCategoryNames(
  categoryId: string,
  names: { nameMn: string; nameEn: string },
) {
  await assertAdmin()

  const [updated] = await db
    .update(categories)
    .set({ nameMn: names.nameMn, nameEn: names.nameEn })
    .where(eq(categories.id, categoryId))
    .returning({ id: categories.id })

  if (!updated) throw new Error('Ангилал олдсонгүй')
  return { ok: true as const }
}

export async function updateCategorySortOrder(categoryId: string, sortOrder: number) {
  await assertAdmin()

  const [updated] = await db
    .update(categories)
    .set({ sortOrder })
    .where(eq(categories.id, categoryId))
    .returning({ id: categories.id })

  if (!updated) throw new Error('Ангилал олдсонгүй')
  return { ok: true as const }
}

/**
 * Refuses to remove a category still holding products — products.category_id
 * is nullable and set-null on delete, so nothing would break, but silently
 * knocking a batch of products out of the storefront nav is the kind of thing
 * that should be a deliberate reassignment, not a side effect of cleanup.
 * The check runs on products_category_id_idx.
 */
export async function removeCategory(categoryId: string) {
  await assertAdmin()

  const [inUse] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.categoryId, categoryId))
    .limit(1)

  if (inUse) {
    throw new Error(
      'Энэ ангилалд бүтээгдэхүүн хамаарч байгаа тул устгах боломжгүй. Эхлээд өөр ангилалд шилжүүлнэ үү',
    )
  }

  const [deleted] = await db
    .delete(categories)
    .where(eq(categories.id, categoryId))
    .returning({ id: categories.id })

  if (!deleted) throw new Error('Ангилал олдсонгүй')

  return { ok: true as const }
}

export interface ProductImageRowInput {
  kind: ProductImageKind
  url: string
  posterUrl: string | null
  alt: string | null
}

export interface NewProductInput {
  slug: string
  nameMn: string
  nameEn: string
  descriptionMn: string | null
  categoryId: string | null
  brandLine: string | null
  hoverImageUrl: string | null
  status: 'draft' | 'active' | 'archived'
  variants: Array<{
    sku: string
    size: string | null
    price: number
    stockQty: number
  }>
  images: ProductImageRowInput[]
}

/**
 * A product with no variant has nothing a shopper can add to cart, so
 * registration always creates its variants alongside the product row —
 * one atomic batch, so a failed variant insert never leaves a stub product
 * hanging around in the catalogue.
 */
export async function insertProduct(input: NewProductInput) {
  await assertAdmin()

  const productId = crypto.randomUUID()

  await atomic([
    db.insert(products).values({
      id: productId,
      slug: input.slug,
      nameMn: input.nameMn,
      nameEn: input.nameEn,
      descriptionMn: input.descriptionMn,
      categoryId: input.categoryId,
      brandLine: input.brandLine,
      hoverImageUrl: input.hoverImageUrl,
      status: input.status,
    }),
    ...insertRows(
      productVariants,
      input.variants.map((variant) => ({
        productId,
        sku: variant.sku,
        size: variant.size,
        price: variant.price,
        stockQty: variant.stockQty,
      })),
    ),
    ...insertImages(productId, input.images),
  ])

  return { slug: input.slug }
}

/**
 * Adds one variant to a product that already exists — new sizes, colors, or
 * any other variation showing up after the product was first listed. Same
 * ledger discipline as receiveStock/setVariant: an opening stock count above
 * zero gets its own inventory_ledger row, so it has the same paper trail a
 * later restock would.
 */
export async function insertVariant(
  slug: string,
  variant: { sku: string; size: string | null; price: number; stockQty: number },
) {
  await assertAdmin()

  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1)

  if (!product) throw new Error('Бүтээгдэхүүн олдсонгүй')

  const id = crypto.randomUUID()

  await atomic([
    db.insert(productVariants).values({
      id,
      productId: product.id,
      sku: variant.sku,
      size: variant.size,
      price: variant.price,
      stockQty: variant.stockQty,
    }),
    variant.stockQty > 0 &&
      db.insert(inventoryLedger).values({
        variantId: id,
        delta: variant.stockQty,
        reason: 'restock',
      }),
  ])

  return { id }
}

/**
 * Removes a variant outright — for the mistake just added, or a size that
 * never sold. Refuses if it has ever shipped in a real order: that's a
 * business record, not a draft, and order_items keeps its own name/SKU
 * snapshot regardless, so the row survives a variant delete either way — this
 * guard is about not letting the catalogue quietly disagree with history.
 * Deactivating (the checkbox already on each row) is the right move there.
 * Also refuses to take the last variant off a product, since a product with
 * none has nothing a shopper can add to cart.
 */
export async function removeVariant(variantId: string) {
  await assertAdmin()

  const [variant] = await db
    .select({ id: productVariants.id, productId: productVariants.productId })
    .from(productVariants)
    .where(eq(productVariants.id, variantId))
    .limit(1)

  if (!variant) throw new Error('Хувилбар олдсонгүй')

  // Both refusals read in one round trip.
  const [sold, [siblings]] = await db.batch([
    db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.variantId, variantId)).limit(1),
    db.select({ value: count(productVariants.id) }).from(productVariants).where(eq(productVariants.productId, variant.productId)),
  ])
  assert(siblings !== undefined, 'count() always returns a row')

  if (sold.length > 0) throw new Error(VARIANT_SOLD_MESSAGE)
  // Zero, if this variant was deleted since it was read: the same refusal.
  if (siblings.value <= 1) throw new Error(LAST_VARIANT_MESSAGE)

  try {
    // Both checks again, atomically with the delete: an order or another
    // delete may have landed since they were read.
    await atomic([
      guard(sql`not ${exists(db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.variantId, variantId)))}`, 'VARIANT_SOLD'),
      hasSiblings(variant.productId),
      db.delete(productVariants).where(eq(productVariants.id, variantId)),
    ])
  } catch (error) {
    if (isGuardFailure(error, 'VARIANT_SOLD')) throw new Error(VARIANT_SOLD_MESSAGE)
    if (isGuardFailure(error, 'LAST_VARIANT')) throw new Error(LAST_VARIANT_MESSAGE)
    throw error
  }

  return { ok: true as const }
}

const VARIANT_SOLD_MESSAGE = 'Энэ хувилбараар захиалга орсон тул устгах боломжгүй. Идэвхгүй болгоно уу'
const LAST_VARIANT_MESSAGE = 'Бүтээгдэхүүнд ядаж нэг хувилбар байх ёстой'

/** Batch guard: the product still has more than one variant. */
function hasSiblings(productId: string) {
  return guard(
    sql`(select count(*) from ${productVariants} where ${productVariants.productId} = ${productId}) > 1`,
    'LAST_VARIANT',
  )
}

/**
 * Promotes one variant to a product of its own.
 *
 * The variant row is *moved*, not copied: cart_items, order_items and
 * inventory_ledger all point at variant ids, so re-creating it under a new id
 * would strand live carts and detach the stock history from the thing it
 * describes. Re-parenting keeps the SKU, the stock count and every reference
 * intact — only which product it hangs off changes.
 *
 * Images are copied rather than moved, since the parent still needs its own,
 * and the description/category/brand line carry over so the new listing starts
 * as a sibling rather than a blank draft.
 *
 * Refuses on the last variant: the parent would be left unbuyable, and a
 * one-variant product is already its own item.
 */
export async function splitVariantIntoProduct(variantId: string) {
  await assertAdmin()

  const { variant, parent } = await readSplitSource(variantId)

  // The size is what tells the two listings apart; SKU is the fallback for
  // variants that carry no size at all.
  const suffix = variant.size?.trim() || variant.sku

  const base = slugify(`${parent.slug}-${suffix}`) || slugify(variant.sku)
  const slug = await uniqueProductSlug(base)

  const images = await db
    .select({
      kind: productImages.kind,
      url: productImages.url,
      posterUrl: productImages.posterUrl,
      alt: productImages.alt,
      sortOrder: productImages.sortOrder,
    })
    .from(productImages)
    .where(eq(productImages.productId, parent.id))
    .orderBy(asc(productImages.sortOrder))
    .limit(PRODUCT_IMAGES_MAX + 1)
  enforceListCap(images, PRODUCT_IMAGES_MAX, 'Зураг')

  const productId = crypto.randomUUID()

  try {
    await atomic([
      hasSiblings(parent.id),
      db.insert(products).values({
        id: productId,
        slug,
        // sizeSuffix keeps a parent already named after the size ("… 30g")
        // from becoming "… 30g 30g".
        nameMn: `${parent.nameMn}${sizeSuffix(parent.nameMn, suffix)}`,
        nameEn: `${parent.nameEn}${sizeSuffix(parent.nameEn, suffix)}`,
        descriptionMn: parent.descriptionMn,
        descriptionEn: parent.descriptionEn,
        categoryId: parent.categoryId,
        brandLine: parent.brandLine,
        hoverImageUrl: parent.hoverImageUrl,
        status: parent.status,
      }),
      ...insertImages(productId, images),
      // Scoped to the parent it was read under, so a variant moved elsewhere
      // in the meantime is not silently re-parented again.
      db
        .update(productVariants)
        .set({ productId })
        .where(and(eq(productVariants.id, variantId), eq(productVariants.productId, parent.id))),
      changed('VARIANT_MOVED'),
    ])
  } catch (error) {
    if (isGuardFailure(error, 'LAST_VARIANT')) throw new Error(SPLIT_SINGLE_MESSAGE)
    if (isGuardFailure(error, 'VARIANT_MOVED')) throw new Error('Хувилбар энэ хооронд өөрчлөгдсөн байна')
    throw error
  }

  return { slug }
}

/** The variant to split off and the product it hangs off, or a clear refusal. */
async function readSplitSource(variantId: string) {
  const [variant] = await db
    .select({
      id: productVariants.id,
      productId: productVariants.productId,
      sku: productVariants.sku,
      size: productVariants.size,
    })
    .from(productVariants)
    .where(eq(productVariants.id, variantId))
    .limit(1)

  if (!variant) throw new Error('Хувилбар олдсонгүй')

  // The parent and its variant count in one round trip.
  const [[parent], [siblings]] = await db.batch([
    db
      .select({
        id: products.id,
        slug: products.slug,
        nameMn: products.nameMn,
        nameEn: products.nameEn,
        descriptionMn: products.descriptionMn,
        descriptionEn: products.descriptionEn,
        categoryId: products.categoryId,
        brandLine: products.brandLine,
        hoverImageUrl: products.hoverImageUrl,
        status: products.status,
      })
      .from(products)
      .where(eq(products.id, variant.productId))
      .limit(1),
    db.select({ value: count(productVariants.id) }).from(productVariants).where(eq(productVariants.productId, variant.productId)),
  ])
  assert(siblings !== undefined, 'count() always returns a row')

  if (!parent) throw new Error('Бүтээгдэхүүн олдсонгүй')
  if (siblings.value <= 1) throw new Error(SPLIT_SINGLE_MESSAGE)
  return { variant, parent }
}

const SPLIT_SINGLE_MESSAGE =
  'Ганц хувилбартай бүтээгдэхүүнийг салгах шаардлагагүй. Энэ нь өөрөө тусдаа бараа'

/**
 * Finds a free slug near `base`, appending -2, -3 … until one is unused. The
 * split button names the new product itself, so it cannot lean on the admin to
 * resolve a collision the way the create form does.
 */
async function uniqueProductSlug(base: string): Promise<string> {
  const seed = base || 'product'
  const candidates = Array.from({ length: SLUG_CANDIDATES_MAX }, (_, index) => (index === 0 ? seed : `${seed}-${index + 1}`))
  assert(candidates.length < D1_BOUND_PARAMETERS_MAX, 'the candidate list fits one D1 statement')

  // One query for every candidate, rather than one round trip per guess.
  const taken = await db.select({ slug: products.slug }).from(products).where(inArray(products.slug, candidates))
  const takenSlugs = new Set(taken.map((row) => row.slug))

  const free = candidates.find((candidate) => !takenSlugs.has(candidate))
  if (!free) throw new Error('Чөлөөтэй slug олдсонгүй. Гараар үүсгэнэ үү')
  return free
}

/**
 * Replaces a product's image/video list wholesale. Entries are ordered by
 * position in the array — the first one is what the catalogue and cart show —
 * so a reorder and a removal are the same operation and cannot half-apply.
 */
export async function replaceProductImages(
  slug: string,
  images: ReadonlyArray<ProductImageRowInput>,
) {
  await assertAdmin()

  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1)

  if (!product) throw new Error('Бүтээгдэхүүн олдсонгүй')

  await atomic([
    db.delete(productImages).where(eq(productImages.productId, product.id)),
    ...insertImages(product.id, images),
  ])
}

/** A product's gallery entries in list order: the first is what the catalogue shows. */
function insertImages(productId: string, images: ReadonlyArray<ProductImageRowInput>) {
  if (images.length === 0) return []
  return insertRows(
    productImages,
    images.map((image, index) => ({
      productId,
      kind: image.kind,
      url: image.url,
      posterUrl: image.kind === 'video' ? image.posterUrl : null,
      alt: image.alt,
      sortOrder: index,
    })),
  )
}

/**
 * Replaces a product's copy blocks (product_content) and before/after pairs
 * (product_comparisons) wholesale in one atomic batch. Empty tabs and blank
 * blocks are dropped rather than stored as empty rows.
 */
export async function replaceProductPortfolio(slug: string, data: AdminPortfolioData) {
  await assertAdmin()

  const [product] = await db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.slug, slug))
    .limit(1)

  if (!product) throw new Error('Бүтээгдэхүүн олдсонгүй')

  const contentRows = buildContentRows(product.id, data)
  const comparisonRows = data.comparisons.map((comparison, index) => ({
    productId: product.id,
    beforeUrl: comparison.beforeUrl,
    afterUrl: comparison.afterUrl,
    alt: comparison.alt,
    sortOrder: index,
  }))

  await atomic([
    db.delete(productContent).where(eq(productContent.productId, product.id)),
    db.delete(productComparisons).where(eq(productComparisons.productId, product.id)),
    ...(contentRows.length > 0 ? insertRows(productContent, contentRows) : []),
    ...(comparisonRows.length > 0 ? insertRows(productComparisons, comparisonRows) : []),
  ])

  return { ok: true as const }
}

function buildContentRows(productId: string, data: AdminPortfolioData) {
  const rows: Array<typeof productContent.$inferInsert> = []

  for (const tab of data.tabs) {
    if (tab.bodyHtml === '') continue
    rows.push({
      productId,
      kind: tab.kind,
      locale: tab.locale,
      title: null,
      bodyHtml: tab.bodyHtml,
      iconSvg: null,
      imageUrl: null,
      linkUrl: null,
      sortOrder: 0,
    })
  }

  let explainerOrder = 0
  for (const item of data.explainers) {
    if (!item.title && !item.bodyHtml) continue
    rows.push({
      productId,
      kind: 'explainer',
      locale: item.locale,
      title: item.title,
      bodyHtml: item.bodyHtml,
      iconSvg: null,
      imageUrl: null,
      linkUrl: null,
      sortOrder: explainerOrder++,
    })
  }

  let featureOrder = 0
  for (const item of data.features) {
    if (!item.title && !item.bodyHtml && !item.iconSvg) continue
    rows.push({
      productId,
      kind: 'feature',
      locale: item.locale,
      title: item.title,
      bodyHtml: item.bodyHtml,
      iconSvg: item.iconSvg,
      imageUrl: null,
      linkUrl: null,
      sortOrder: featureOrder++,
    })
  }

  let styleOrder = 0
  for (const item of data.styles) {
    if (!item.title && !item.bodyHtml && !item.imageUrl && !item.linkUrl) continue
    rows.push({
      productId,
      kind: 'style',
      locale: item.locale,
      title: item.title,
      bodyHtml: item.bodyHtml,
      iconSvg: null,
      imageUrl: item.imageUrl,
      linkUrl: item.linkUrl,
      sortOrder: styleOrder++,
    })
  }

  return rows
}

export interface ProductUpdate {
  slug: string
  nameMn: string
  nameEn: string
  descriptionMn: string | null
  categoryId: string | null
  brandLine: string | null
  hoverImageUrl: string | null
  status: 'draft' | 'active' | 'archived'
}

/** Slug is the lookup key here, not something this edits — see ProductForm's
 * slugEditable prop for why. */
export async function updateProductRow(input: ProductUpdate) {
  await assertAdmin()

  const updated = await db
    .update(products)
    .set({
      nameMn: input.nameMn,
      nameEn: input.nameEn,
      descriptionMn: input.descriptionMn,
      categoryId: input.categoryId,
      brandLine: input.brandLine,
      hoverImageUrl: input.hoverImageUrl,
      status: input.status,
    })
    .where(eq(products.slug, input.slug))
    .returning({ id: products.id })

  // Without this, a product renamed or deleted meanwhile is "saved" silently.
  if (updated.length === 0) throw new Error('Бүтээгдэхүүн олдсонгүй')
  return { ok: true as const }
}
