import { createServerFn } from '@tanstack/react-start'
import { formatDate } from '~/lib/dates'
import { and, eq, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~/db'
import { atomic, changed, exists, guard } from '~/db/atomic'
import { inventoryLedger, orders, productVariants } from '~/db/schema'
import { isGuardFailure, isUniqueViolation } from '../api/db-errors'
import { expireCheckout } from '../orders/expire'
import { deliverOrderReceipt } from '../orders/receipt'
import { assertTransition, isPaid } from '../orders/state'
import { loadShippingRates, saveShippingRates } from '../settings'
import { availableProviders } from '../payments/registry'
import { createAdminInvoiceInput } from './invoice-lines'
import {
  adminInvoiceDetail,
  issueAdminInvoice,
  listAdminInvoices,
} from './invoices'
import {
  assertAdmin,
  categoryOptions,
  dashboard,
  insertCategory,
  insertProduct,
  insertVariant,
  listCategories,
  listOrders,
  listOrdersForExport,
  listProducts,
  listVariants,
  orderDetail,
  productDetail,
  removeCategory,
  removeVariant,
  replaceProductImages,
  replaceProductPortfolio,
  splitVariantIntoProduct,
  updateCategoryNames,
  updateCategorySortOrder,
  updateProductRow,
  type AdminPortfolioData,
  type AdminTabKind,
} from './internal'

export type { AdminPortfolioData, AdminTabKind }
import { formatAddress } from '~/lib/address'
import { assert } from '~/lib/assert'
import { munguToTugrik } from '~/lib/money'
import type { InvoiceMethod } from '~/lib/payment-methods'
import { sanitizeRichText } from '~/lib/rich-text'
import { STATUS_LABEL } from '~/lib/order-status'
import { writeXlsx } from './xlsx'

/**
 * Admin's public surface. Routes import from HERE only.
 * Exports server functions and types, nothing else — see cart/cart.ts.
 */

export const getDashboard = createServerFn({ method: 'GET' }).handler(() =>
  dashboard(),
)

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')

export const getOrdersInput = z.object({
  status: z.string().max(32).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  /** Far past the last real page; keeps the row offset a safe integer. */
  page: z.number().int().min(1).max(1_000_000).optional(),
  pageSize: z.number().int().min(1).max(100).optional(),
})

export const getOrders = createServerFn({ method: 'GET' })
  .validator(getOrdersInput)
  .handler(({ data }) => listOrders(data))

export const exportOrdersInput = z.object({
  status: z.string().max(32).optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
})

/**
 * The date filter and status chip apply; pagination doesn't — the point of
 * an export is everything that matches, not just the page on screen.
 */
export const exportOrders = createServerFn({ method: 'POST' })
  .validator(exportOrdersInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    const exportRows = await listOrdersForExport(data)
    const bytes = writeXlsx({
      sheetName: 'Захиалга',
      columns: [
        { header: 'Дугаар', width: 20 },
        { header: 'Огноо', width: 12 },
        { header: 'Утас', width: 14 },
        { header: 'Хаяг', width: 40 },
        { header: 'Ширхэг', width: 10 },
        { header: 'Дүн (₮)', width: 14 },
        { header: 'Төлөв', width: 18 },
      ],
      rows: exportRows.map((order) => [
        order.orderNo,
        formatDate(order.createdAt),
        order.phone,
        order.address ? formatAddress(order.address) : '—',
        order.items,
        munguToTugrik(order.total),
        STATUS_LABEL[order.status],
      ]),
    })

    return {
      filename: `zahialga-${new Date().toISOString().slice(0, 10)}.xlsx`,
      base64: Buffer.from(bytes).toString('base64'),
    }
  })

export const orderNoInput = z.object({ orderNo: z.string().min(1).max(45) })

export const getOrderDetail = createServerFn({ method: 'GET' })
  .validator(orderNoInput)
  .handler(({ data }) => orderDetail(data.orderNo))

/**
 * Sends the receipt e-mail for an order by hand.
 *
 * Settlement already tries once, but that attempt is fire-and-forget and
 * swallows its own failures on purpose (see orders/receipt.ts) — a receipt
 * that never arrived leaves one log line and no way to retry from inside the
 * app. This is that way, and unlike the automatic path it reports back: the
 * admin sees "sent", "no address on file", or the actual mail error, rather
 * than a button that always claims success.
 *
 * Safe to press twice. The worst case is a customer with two copies of their
 * receipt, which beats a customer with none.
 */
export const sendOrderReceiptNow = createServerFn({ method: 'POST' })
  .validator(orderNoInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    const [order] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.orderNo, data.orderNo))
      .limit(1)

    if (!order) throw new Error('Захиалга олдсонгүй')

    // The mail's headline is "Захиалга баталгаажлаа" — it must not go out for
    // an order whose money never arrived.
    if (!isPaid(order.status)) {
      throw new Error('Төлбөр төлөгдөөгүй захиалгын баримт илгээхгүй')
    }

    try {
      return { outcome: await deliverOrderReceipt(data.orderNo) }
    } catch (error) {
      // The reason is the point of pressing the button, so it goes to the
      // admin as well as the log rather than becoming a generic failure.
      console.error(`Manual receipt send failed for ${data.orderNo}:`, error)
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`И-мэйл илгээж чадсангүй: ${reason}`)
    }
  })

export const getProducts = createServerFn({ method: 'GET' }).handler(() =>
  listProducts(),
)

export const slugInput = z.object({ slug: z.string().min(1).max(128) })

export const getProductDetail = createServerFn({ method: 'GET' })
  .validator(slugInput)
  .handler(({ data }) => productDetail(data.slug))

export const setOrderStatusInput = z.object({
  orderNo: z.string().min(1).max(45),
  status: z.enum([
    'paid',
    'processing',
    'shipped',
    'delivered',
    'cancelled',
    'refunded',
    'expired',
  ]),
})

/**
 * Moves an order along. Refuses illegal jumps via the same state machine the
 * payment path uses — an admin can make a mistake as easily as a callback can.
 */
export const setOrderStatus = createServerFn({ method: 'POST' })
  .validator(setOrderStatusInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    const [existing] = await db
      .select({ id: orders.id, status: orders.status })
      .from(orders)
      .where(eq(orders.orderNo, data.orderNo))
      .limit(1)

    if (!existing) throw new Error('Захиалга олдсонгүй')

    /**
     * Killing a checkout by hand has to reach QPay, not just our own row.
     * Marking an order cancelled while its invoice stays payable is how a
     * customer pays days later for something nobody will ever ship, so this
     * goes through the same helper the sweep uses.
     */
    if (existing.status === 'pending_payment') {
      if (data.status === 'cancelled' || data.status === 'expired') {
        const result = await expireCheckout(existing.id, data.status)
        if (result === 'cancel_failed') {
          throw new Error('Төлбөрийн нэхэмжлэхийг цуцалж чадсангүй. Түр хүлээгээд дахин оролдоно уу.')
        }
        if (result === 'not_pending') {
          throw new Error('Захиалгын төлөв өөрчлөгдсөн байна. Хуудсаа шинэчилнэ үү.')
        }
        return { ok: true as const, status: data.status }
      }
    }

    assertTransition(existing.status, data.status)

    try {
      // Conditional on the status just checked: if someone else moved the
      // order in the meantime, the update matches nothing and the batch stops.
      await atomic([
        db
          .update(orders)
          .set({ status: data.status })
          .where(and(eq(orders.id, existing.id), eq(orders.status, existing.status))),
        changed('ORDER_CHANGED'),
      ])
    } catch (error) {
      if (isGuardFailure(error, 'ORDER_CHANGED')) {
        throw new Error('Захиалгын төлөв өөрчлөгдсөн байна. Хуудсаа шинэчилнэ үү')
      }
      throw error
    }

    return { ok: true as const, status: data.status }
  })

export const setVariantInput = z.object({
  variantId: z.uuid(),
  /** Mungu. Integer only — see lib/money.ts. */
  price: z.number().int().min(0).max(1_000_000_000),
  stockQty: z.number().int().min(0).max(1_000_000),
  isActive: z.boolean(),
})

/**
 * Edits price and stock. Any stock change writes an inventory_ledger row in the
 * same atomic batch, so the number in product_variants always has an
 * explanation — that invariant is the whole point of the ledger.
 */
export const setVariant = createServerFn({ method: 'POST' })
  .validator(setVariantInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    const [current] = await db
      .select({ id: productVariants.id, stockQty: productVariants.stockQty })
      .from(productVariants)
      .where(eq(productVariants.id, data.variantId))
      .limit(1)

    if (!current) throw new Error('Хувилбар олдсонгүй')

    const delta = data.stockQty - current.stockQty
    assert(Number.isSafeInteger(delta), 'stock counts are bounded integers')

    try {
      await atomic([
        // The ledger delta is computed from the stock just read; if a sale
        // moved it since, that delta would be a lie, so stop instead.
        guard(
          exists(
            db
              .select({ id: productVariants.id })
              .from(productVariants)
              .where(and(eq(productVariants.id, data.variantId), eq(productVariants.stockQty, current.stockQty))),
          ),
          'STOCK_CHANGED',
        ),
        db
          .update(productVariants)
          .set({ price: data.price, stockQty: data.stockQty, isActive: data.isActive })
          .where(eq(productVariants.id, data.variantId)),
        delta !== 0 &&
          db.insert(inventoryLedger).values({
            variantId: data.variantId,
            delta,
            reason: delta > 0 ? 'restock' : 'manual_adjustment',
          }),
      ])
    } catch (error) {
      if (isGuardFailure(error, 'STOCK_CHANGED')) {
        throw new Error('Үлдэгдэл энэ хооронд өөрчлөгдсөн байна. Хуудсаа шинэчлээд дахин оролдоно уу')
      }
      throw error
    }

    return { ok: true as const }
  })

export const getCategoryOptions = createServerFn({ method: 'GET' }).handler(
  () => categoryOptions(),
)

export const getCategories = createServerFn({ method: 'GET' }).handler(() =>
  listCategories(),
)

export const createCategoryInput = z.object({
  slug: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'зөвхөн латин жижиг үсэг, тоо, зураас'),
  nameMn: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
  sortOrder: z.number().int().min(0).max(9999),
})

export const createCategory = createServerFn({ method: 'POST' })
  .validator(createCategoryInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    try {
      return await insertCategory(data)
    } catch (err) {
      if (isUniqueViolation(err, 'categories.slug')) {
        throw new Error('Ийм slug-тай ангилал аль хэдийн бүртгэлтэй байна')
      }
      throw err
    }
  })

export const deleteCategoryInput = z.object({ categoryId: z.uuid() })

export const deleteCategory = createServerFn({ method: 'POST' })
  .validator(deleteCategoryInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return removeCategory(data.categoryId)
  })

export const renameCategoryInput = z.object({
  categoryId: z.uuid(),
  nameMn: z.string().trim().min(1).max(100),
  nameEn: z.string().trim().min(1).max(100),
})

export const renameCategory = createServerFn({ method: 'POST' })
  .validator(renameCategoryInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return updateCategoryNames(data.categoryId, {
      nameMn: data.nameMn,
      nameEn: data.nameEn,
    })
  })

export const setCategorySortOrderInput = z.object({
  categoryId: z.uuid(),
  sortOrder: z.number().int().min(0).max(9999),
})

export const setCategorySortOrder = createServerFn({ method: 'POST' })
  .validator(setCategorySortOrderInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return updateCategorySortOrder(data.categoryId, data.sortOrder)
  })

/**
 * An http(s) URL — images are hosted elsewhere (CDN links). A site-relative
 * path is also accepted: the packshots seeded into public/ are stored that
 * way, and rejecting them would make their products unsaveable.
 */
const imageUrl = z
  .string()
  .trim()
  .max(1000)
  .regex(
    /^(https?:\/\/|\/)\S*$/i,
    'Зургийн хаяг http://, https:// эсвэл / -ээр эхлэх ёстой',
  )

const optionalImageUrl = z.union([z.literal(''), imageUrl]).optional()

const httpUrl = z
  .string()
  .trim()
  .max(1000)
  .regex(/^https?:\/\/\S+$/i, 'Холбоос http:// эсвэл https:// -ээр эхлэх ёстой')

const optionalHttpUrl = z.union([z.literal(''), httpUrl]).optional()

const PRODUCT_IMAGES_MAX = 24
const PORTFOLIO_ITEMS_MAX = 12
const ICON_SVG_MAX = 20_000

const contentLocale = z.enum(['en', 'mn'])

const optionalIconSvg = z
  .string()
  .trim()
  .max(ICON_SVG_MAX)
  .refine(
    (value) => value === '' || value.startsWith('<svg'),
    'Icon SVG нь <svg -ээр эхлэх ёстой',
  )
  .optional()

export const productImageInput = z
  .object({
    kind: z.enum(['image', 'video']).default('image'),
    url: imageUrl,
    posterUrl: imageUrl.optional(),
    alt: z.string().max(200).optional(),
  })
  .superRefine((item, ctx) => {
    if (item.kind === 'video' && !item.posterUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['posterUrl'],
        message: 'Видеоны нүүр зураг (poster URL) заавал шаардлагатай',
      })
    }
    if (item.kind === 'image' && item.posterUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['posterUrl'],
        message: 'Зурагт poster URL байх ёсгүй',
      })
    }
  })

export const productVariantInput = z.object({
  sku: z.string().trim().min(1).max(64),
  size: z.string().trim().max(64).optional(),
  /** Mungu. Integer only — see lib/money.ts. */
  price: z.number().int().min(0).max(1_000_000_000),
  stockQty: z.number().int().min(0).max(1_000_000),
})

/**
 * The description comes from the admin rich-text editor as HTML. It is
 * sanitised here rather than on display: the browser's own sanitising is a
 * courtesy the server can't rely on, and a stored value that has already
 * passed the allowlist is one the storefront can render without thinking.
 * The generous length is markup overhead — a few tags per paragraph.
 */
const descriptionHtml = z
  .string()
  .max(20_000)
  .transform(sanitizeRichText)
  .optional()

export const createProductInput = z.object({
  slug: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'зөвхөн латин жижиг үсэг, тоо, зураас'),
  nameMn: z.string().min(1).max(200),
  nameEn: z.string().min(1).max(200),
  descriptionMn: descriptionHtml,
  categoryId: z.uuid().optional(),
  brandLine: z.string().max(200).optional(),
  hoverImageUrl: optionalImageUrl,
  status: z.enum(['draft', 'active', 'archived']),
  variants: z.array(productVariantInput).min(1).max(20),
  images: z.array(productImageInput).max(PRODUCT_IMAGES_MAX),
})

/**
 * Registers a new product with its sellable variants. Unique slug/SKU
 * violations come back from D1 as a UNIQUE constraint failure — surfaced here
 * as a message a shop owner can act on instead of the raw driver error.
 */
export const createProduct = createServerFn({ method: 'POST' })
  .validator(createProductInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    const skus = data.variants.map((variant) => variant.sku)
    if (new Set(skus).size !== skus.length) {
      throw new Error('Хувилбаруудын SKU давхардсан байна')
    }

    try {
      return await insertProduct({
        slug: data.slug,
        nameMn: data.nameMn,
        nameEn: data.nameEn,
        descriptionMn: data.descriptionMn || null,
        categoryId: data.categoryId ?? null,
        brandLine: data.brandLine ?? null,
        hoverImageUrl: data.hoverImageUrl || null,
        status: data.status,
        variants: data.variants.map((variant) => ({
          sku: variant.sku,
          size: variant.size || null,
          price: variant.price,
          stockQty: variant.stockQty,
        })),
        images: data.images.map((image) => ({
          kind: image.kind,
          url: image.url,
          posterUrl: image.kind === 'video' ? (image.posterUrl ?? null) : null,
          alt: image.alt || null,
        })),
      })
    } catch (err) {
      if (isUniqueViolation(err, 'products.slug') || isUniqueViolation(err, 'product_variants.sku')) {
        throw new Error('Ийм slug эсвэл SKU аль хэдийн бүртгэлтэй байна')
      }
      throw err
    }
  })

export const addVariantInput = z.object({
  slug: z.string().min(1).max(128),
  variant: productVariantInput,
})

/**
 * Adds a variant to a product that already has a listing — a new size the
 * supplier just started carrying, say. Separate from createProduct because
 * the product row, its slug, and its other variants are untouched.
 */
export const addVariant = createServerFn({ method: 'POST' })
  .validator(addVariantInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    try {
      return await insertVariant(data.slug, {
        sku: data.variant.sku,
        size: data.variant.size || null,
        price: data.variant.price,
        stockQty: data.variant.stockQty,
      })
    } catch (err) {
      if (isUniqueViolation(err, 'product_variants.sku')) {
        throw new Error('Ийм SKU аль хэдийн бүртгэлтэй байна')
      }
      throw err
    }
  })

export const deleteVariantInput = z.object({ variantId: z.uuid() })

export const deleteVariant = createServerFn({ method: 'POST' })
  .validator(deleteVariantInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return removeVariant(data.variantId)
  })

export const splitVariantInput = z.object({ variantId: z.uuid() })

/**
 * Promotes a variant to a standalone product. Returns the new product's slug so
 * the caller can send the admin straight to it.
 */
export const splitVariant = createServerFn({ method: 'POST' })
  .validator(splitVariantInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return splitVariantIntoProduct(data.variantId)
  })

export const updateProductInput = z.object({
  slug: z.string().min(1).max(128),
  nameMn: z.string().min(1).max(200),
  nameEn: z.string().min(1).max(200),
  descriptionMn: descriptionHtml,
  categoryId: z.uuid().optional(),
  brandLine: z.string().max(200).optional(),
  hoverImageUrl: optionalImageUrl,
  status: z.enum(['draft', 'active', 'archived']),
})

export const updateProduct = createServerFn({ method: 'POST' })
  .validator(updateProductInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    return updateProductRow({
      slug: data.slug,
      nameMn: data.nameMn,
      nameEn: data.nameEn,
      descriptionMn: data.descriptionMn || null,
      categoryId: data.categoryId ?? null,
      brandLine: data.brandLine ?? null,
      hoverImageUrl: data.hoverImageUrl || null,
      status: data.status,
    })
  })

export const setProductImagesInput = z.object({
  slug: z.string().min(1).max(128),
  images: z.array(productImageInput).max(PRODUCT_IMAGES_MAX),
})

export const setProductImages = createServerFn({ method: 'POST' })
  .validator(setProductImagesInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    return replaceProductImages(
      data.slug,
      data.images.map((image) => ({
        kind: image.kind,
        url: image.url,
        posterUrl: image.kind === 'video' ? (image.posterUrl ?? null) : null,
        alt: image.alt || null,
      })),
    )
  })

const portfolioTabInput = z.object({
  kind: z.enum(['details', 'how_to_use', 'ingredients', 'description']),
  locale: contentLocale,
  bodyHtml: descriptionHtml,
})

const portfolioExplainerInput = z.object({
  locale: contentLocale,
  title: z.string().trim().max(200).optional(),
  bodyHtml: descriptionHtml,
})

const portfolioFeatureInput = z.object({
  locale: contentLocale,
  title: z.string().trim().max(200).optional(),
  bodyHtml: descriptionHtml,
  iconSvg: optionalIconSvg,
})

const portfolioStyleInput = z.object({
  locale: contentLocale,
  title: z.string().trim().max(200).optional(),
  bodyHtml: descriptionHtml,
  imageUrl: optionalImageUrl,
  linkUrl: optionalHttpUrl,
})

const portfolioComparisonInput = z.object({
  beforeUrl: imageUrl,
  afterUrl: imageUrl,
  alt: z.string().trim().max(200).optional(),
})

export const setProductPortfolioInput = z.object({
  slug: z.string().min(1).max(128),
  tabs: z
    .array(portfolioTabInput)
    .max(4)
    .refine(
      (tabs) => new Set(tabs.map((tab) => tab.kind)).size === tabs.length,
      'Табын төрөл давхардсан байна',
    ),
  explainers: z.array(portfolioExplainerInput).max(PORTFOLIO_ITEMS_MAX),
  features: z.array(portfolioFeatureInput).max(PORTFOLIO_ITEMS_MAX),
  styles: z.array(portfolioStyleInput).max(PORTFOLIO_ITEMS_MAX),
  comparisons: z.array(portfolioComparisonInput).max(PORTFOLIO_ITEMS_MAX),
})

export const setProductPortfolio = createServerFn({ method: 'POST' })
  .validator(setProductPortfolioInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    return replaceProductPortfolio(data.slug, {
      tabs: data.tabs.map((tab) => ({
        kind: tab.kind,
        locale: tab.locale,
        bodyHtml: tab.bodyHtml ?? '',
      })),
      explainers: data.explainers.map((item) => ({
        locale: item.locale,
        title: item.title || null,
        bodyHtml: item.bodyHtml || null,
      })),
      features: data.features.map((item) => ({
        locale: item.locale,
        title: item.title || null,
        bodyHtml: item.bodyHtml || null,
        iconSvg: item.iconSvg || null,
      })),
      styles: data.styles.map((item) => ({
        locale: item.locale,
        title: item.title || null,
        bodyHtml: item.bodyHtml || null,
        imageUrl: item.imageUrl || null,
        linkUrl: item.linkUrl || null,
      })),
      comparisons: data.comparisons.map((item) => ({
        beforeUrl: item.beforeUrl,
        afterUrl: item.afterUrl,
        alt: item.alt || null,
      })),
    })
  })

export const getVariants = createServerFn({ method: 'GET' }).handler(() =>
  listVariants(),
)

export const receiveStockInput = z.object({
  lines: z
    .array(
      z.object({
        variantId: z.uuid(),
        /** Units arriving. 0 means "only correct the price". */
        qty: z.number().int().min(0).max(1_000_000),
        /** Mungu. The new selling price for this variant. */
        price: z.number().int().min(0).max(1_000_000_000),
      }),
    )
    .min(1)
    .max(200),
})

/**
 * A goods-received note: several variants restocked and repriced in one pass.
 *
 * One atomic batch for the whole sheet — a delivery that half-applied would
 * leave the shop guessing which lines it still has to enter. Each arriving unit
 * writes a `restock` ledger row, same as a single-variant edit does, so the
 * stock number keeps its explanation.
 */
export const receiveStock = createServerFn({ method: 'POST' })
  .validator(receiveStockInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    try {
      await atomic(
        data.lines.flatMap((line) => [
          guard(
            exists(db.select({ id: productVariants.id }).from(productVariants).where(eq(productVariants.id, line.variantId))),
            'VARIANT_NOT_FOUND',
          ),
          // Added in SQL, not computed from a read: nothing to go stale.
          db
            .update(productVariants)
            .set({ price: line.price, stockQty: sql`${productVariants.stockQty} + ${line.qty}` })
            .where(eq(productVariants.id, line.variantId)),
          line.qty > 0 &&
            db.insert(inventoryLedger).values({
              variantId: line.variantId,
              delta: line.qty,
              reason: 'restock',
            }),
        ]),
      )
    } catch (error) {
      if (isGuardFailure(error, 'VARIANT_NOT_FOUND')) throw new Error('Хувилбар олдсонгүй')
      throw error
    }

    return { ok: true as const, lines: data.lines.length }
  })

export const getInvoiceMethods = createServerFn({ method: 'GET' }).handler(
  async () => {
    await assertAdmin()
    // Manual is always on offer: it needs nothing configured.
    const methods: InvoiceMethod[] = [...availableProviders(), 'manual']
    return methods
  },
)

export const getAdminInvoices = createServerFn({ method: 'GET' }).handler(
  async () => {
    await assertAdmin()
    return listAdminInvoices()
  },
)

export const getAdminInvoice = createServerFn({ method: 'GET' })
  .validator(orderNoInput)
  .handler(async ({ data }) => {
    await assertAdmin()
    return adminInvoiceDetail(data.orderNo)
  })

/**
 * Issues a QPay or StorePay invoice for any mix of catalog items and custom
 * lines, or records a sale already paid outside them (method `manual`).
 * Cancelling a pending one goes through setOrderStatus('cancelled'), which
 * already cancels the invoice at the provider.
 */
export const createAdminInvoice = createServerFn({ method: 'POST' })
  .validator(createAdminInvoiceInput)
  .handler(async ({ data }) => {
    const admin = await assertAdmin()
    return issueAdminInvoice(data, admin.id)
  })

export const getShopSettings = createServerFn({ method: 'GET' }).handler(
  async () => {
    await assertAdmin()
    return loadShippingRates()
  },
)

export const setShippingRatesInput = z.object({
  /** Mungu. */
  fee: z.number().int().min(0).max(100_000_000),
  freeThreshold: z.number().int().min(0).max(10_000_000_000),
})

export const setShippingRates = createServerFn({ method: 'POST' })
  .validator(setShippingRatesInput)
  .handler(async ({ data }) => {
    await assertAdmin()

    await saveShippingRates(data)
    return { ok: true as const }
  })
