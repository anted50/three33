import { describe, expect, it, vi } from 'vitest'
import type { z } from 'zod'
import { atomic, insertRows } from '~/db/atomic'
import { db } from '~/db'
import { appointments, orderItems, orders, payments, productImages, productVariants, products, services } from '~/db/schema'

/**
 * The admin read and write paths on a real local D1: that the queries and
 * mutations the admin pages are built from return and persist the rows, counts
 * and order the pages show. The session check is faked; what is under test is
 * the SQL and server-function validation.
 */

vi.mock('./auth-internal', () => ({ assertAdminSession: vi.fn(async () => ({ id: 'admin' })) }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => {
    let schema: z.ZodType | null = null
    const builder = {
      validator(input: z.ZodType) {
        schema = input
        return builder
      },
      handler(run: (options: { data: unknown }) => unknown) {
        return (options?: { data?: unknown }) => run({ data: schema === null ? undefined : schema.parse(options?.data) })
      },
    }
    return builder
  },
}))

const { dashboard, listOrders, orderDetail, productDetail, removeVariant } = await import('./internal')
const { setProductImages, setProductPortfolio, updateProduct } = await import('./admin')

let sequence = 0

/**
 * An order whose lines are inserted in the given order. Line ids are random
 * UUIDs, so any query that orders by id would shuffle them.
 */
async function orderWithLines(lineNames: string[], status: 'paid' | 'pending_payment' = 'paid') {
  const number = ++sequence
  const orderId = crypto.randomUUID()
  const orderNo = `A-${number}`
  await atomic([
    db.insert(orders).values({
      id: orderId,
      orderNo,
      status,
      subtotal: 1000,
      shippingFee: 0,
      total: 1000,
      shippingAddressSnapshot: { name: null, phone: '99112233', email: null, address: 'UB' },
      contactPhone: '99112233',
      expiresAt: new Date(Date.now() + 3600e3),
      accessTokenHash: 'h',
      // Newest of all, so the dashboard's five most recent include it.
      createdAt: new Date(Date.now() + number * 1000),
    }),
    ...insertRows(
      orderItems,
      lineNames.map((name) => ({ orderId, skuSnapshot: 'CUSTOM', nameSnapshot: name, unitPrice: 500, qty: 2 })),
    ),
    db.insert(payments).values({ orderId, provider: 'qpay', invoiceId: `INV-${number}`, amount: 1000 }),
  ])
  return { orderId, orderNo }
}

async function productWithVariants(variantCount: number) {
  const number = ++sequence
  const productId = crypto.randomUUID()
  const variantIds = Array.from({ length: variantCount }, () => crypto.randomUUID())
  await atomic([
    db.insert(products).values({ id: productId, slug: `p-${number}`, nameMn: 'p', nameEn: 'p', status: 'active' }),
    ...insertRows(
      productVariants,
      variantIds.map((id, index) => ({ id, productId, sku: `SKU-${number}-${index}`, price: 1000 + index, stockQty: 3 })),
    ),
    db.insert(productImages).values({ productId, url: '/a.jpg', alt: null, sortOrder: 0 }),
  ])
  return { slug: `p-${number}`, variantIds }
}

describe('dashboard', () => {
  it('shows each recent order\'s first line and its line count', async () => {
    // Goal: the correlated subqueries must see the outer order. A bare "id"
    // resolved to order_items.id, so every order showed no item and 0 lines.
    const { orderNo } = await orderWithLines(['Clay', 'Comb', 'Oil'])
    const result = await dashboard()
    const recent = result.recent.find((order) => order.orderNo === orderNo)
    expect(recent?.item).toBe('Clay')
    expect(recent?.lines).toBe(3)
    expect(result.salesSeries.length).toBeGreaterThan(0)
    expect(result.salesSeries.length).toBeLessThanOrEqual(31)
  })

  it('lists upcoming bookings soonest first, and the latest bookings made, without unpaid holds', async () => {
    const serviceId = crypto.randomUUID()
    await db.insert(services).values({ id: serviceId, name: 'Haircut', durationMinutes: 45 })
    const hour = 60 * 60 * 1000
    const now = Date.now()
    let n = 0
    const booking = (startsInHours: number, extra: Partial<typeof appointments.$inferInsert> = {}) => {
      const startsAt = new Date(now + startsInHours * hour)
      return {
        id: crypto.randomUUID(),
        bookingNo: `BK-DASH-${++n}`,
        serviceId,
        serviceName: 'Haircut',
        durationMinutes: 45,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60 * 1000),
        customerName: `Dash ${n}`,
        customerPhone: '99000000',
        source: 'admin' as const,
        status: 'booked' as const,
        bookingFee: 0,
        accessTokenHash: 'h',
        ...extra,
      }
    }
    const past = booking(-5)
    const later = booking(30)
    const sooner = booking(20)
    const cancelled = booking(25, { status: 'cancelled', cancelledAt: new Date() })
    const hold = booking(35, {
      source: 'online',
      status: 'pending',
      bookingFee: 1_000_000,
      customerEmail: 'hold@example.com',
      expiresAt: new Date(now + hour),
    })
    await db.insert(appointments).values([past, later, sooner, cancelled, hold])

    const { upcomingBookings, latestBookings } = await dashboard()
    const mine = (rows: { bookingNo: string }[]) => rows.map((r) => r.bookingNo).filter((no) => no.startsWith('BK-DASH-'))
    expect(mine(upcomingBookings)).toEqual([sooner.bookingNo, later.bookingNo])
    expect(mine(latestBookings)).not.toContain(hold.bookingNo)
    expect(mine(latestBookings)).toContain(cancelled.bookingNo)
    expect(latestBookings.length).toBeLessThanOrEqual(5)
  })
})

describe('orderDetail', () => {
  it('returns the lines in the order they were entered, with the payment', async () => {
    const names = ['first', 'second', 'third', 'fourth', 'fifth']
    const { orderNo } = await orderWithLines(names)
    const detail = await orderDetail(orderNo)
    expect(detail?.items.map((item) => item.name)).toEqual(names)
    expect(detail?.payment?.provider).toBe('qpay')
    expect(detail).not.toHaveProperty('id')
  })

  it('returns null for an order that does not exist', async () => {
    expect(await orderDetail('NO-SUCH-ORDER')).toBeNull()
  })
})

describe('listOrders', () => {
  it('pages the rows and counts every match', async () => {
    for (let index = 0; index < 3; index++) await orderWithLines(['x'])
    const firstPage = await listOrders({ status: 'paid', page: 1, pageSize: 2 })
    expect(firstPage.rows).toHaveLength(2)
    expect(firstPage.total).toBeGreaterThanOrEqual(3)
    expect(firstPage.rows[0]?.items).toBe(2)

    const pastTheEnd = await listOrders({ status: 'paid', page: 1000, pageSize: 2 })
    expect(pastTheEnd.rows).toHaveLength(0)
    expect(pastTheEnd.total).toBe(firstPage.total)
  })

  it('keeps unpaid checkouts out of "all"', async () => {
    const { orderNo } = await orderWithLines(['x'], 'pending_payment')
    const all = await listOrders({ status: 'all', pageSize: 100 })
    expect(all.rows.map((row) => row.orderNo)).not.toContain(orderNo)
  })
})

describe('productDetail and removeVariant', () => {
  it('returns the variants cheapest first, and the images', async () => {
    const { slug } = await productWithVariants(2)
    const detail = await productDetail(slug)
    expect(detail?.variants.map((variant) => variant.price)).toEqual([1000, 1001])
    expect(detail?.images).toHaveLength(1)
  })

  it('removes a spare variant but refuses the last one', async () => {
    const { slug, variantIds } = await productWithVariants(2)
    await removeVariant(variantIds[0]!)
    await expect(removeVariant(variantIds[1]!)).rejects.toThrow('ядаж нэг хувилбар')
    expect((await productDetail(slug))?.variants).toHaveLength(1)
  })
})

describe('setProductImages and hoverImageUrl', () => {
  it('stores images and videos with required posterUrl and rejects invalid pairs', async () => {
    const { slug } = await productWithVariants(1)

    await setProductImages({
      data: {
        slug,
        images: [
          { kind: 'image', url: '/packshot.webp', alt: 'Pack' },
          {
            kind: 'video',
            url: 'https://cdn.example/demo.mp4',
            posterUrl: 'https://cdn.example/demo.jpg',
            alt: 'Demo',
          },
        ],
      },
    })

    const detail = await productDetail(slug)
    expect(detail?.images).toEqual([
      { kind: 'image', url: '/packshot.webp', posterUrl: null, alt: 'Pack' },
      { kind: 'video', url: 'https://cdn.example/demo.mp4', posterUrl: 'https://cdn.example/demo.jpg', alt: 'Demo' },
    ])

    // Video without poster is rejected by zod.
    expect(() =>
      setProductImages({
        data: { slug, images: [{ kind: 'video', url: 'https://cdn.example/no-poster.mp4' }] },
      }),
    ).toThrow()

    // Image with poster is rejected by zod.
    expect(() =>
      setProductImages({
        data: {
          slug,
          images: [{ kind: 'image', url: '/a.jpg', posterUrl: '/p.jpg' }],
        },
      }),
    ).toThrow()
  })

  it('updates hoverImageUrl and converts empty string to null', async () => {
    const { slug } = await productWithVariants(1)

    await updateProduct({
      data: {
        slug,
        nameMn: 'p',
        nameEn: 'p',
        hoverImageUrl: 'https://cdn.example/hover.webp',
        status: 'active',
      },
    })
    expect((await productDetail(slug))?.hoverImageUrl).toBe('https://cdn.example/hover.webp')

    await updateProduct({
      data: {
        slug,
        nameMn: 'p',
        nameEn: 'p',
        hoverImageUrl: '',
        status: 'active',
      },
    })
    expect((await productDetail(slug))?.hoverImageUrl).toBeNull()
  })
})

describe('setProductPortfolio', () => {
  it('replaces portfolio rows atomically, sanitises HTML, and drops empty tabs', async () => {
    const { slug } = await productWithVariants(1)

    await setProductPortfolio({
      data: {
        slug,
        tabs: [
          { kind: 'details', locale: 'mn', bodyHtml: '<p><strong>Барилт</strong></p><script>alert(1)</script>' },
          { kind: 'how_to_use', locale: 'en', bodyHtml: '   ' },
          { kind: 'ingredients', locale: 'en', bodyHtml: '<p onclick="bad()">AQUA</p>' },
          { kind: 'description', locale: 'en', bodyHtml: '' },
        ],
        explainers: [
          { locale: 'en', title: 'What is it?', bodyHtml: '<p>Great<img src=x onerror=alert(1)></p>' },
        ],
        features: [
          {
            locale: 'mn',
            title: 'Хүчтэй',
            bodyHtml: '<p>Өдөржин</p>',
            iconSvg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
          },
        ],
        styles: [
          {
            locale: 'en',
            title: 'Slick Back',
            bodyHtml: '<p>Smooth</p>',
            imageUrl: 'https://cdn.example/style.jpg',
            linkUrl: 'https://brand.example/guide',
          },
        ],
        comparisons: [
          { beforeUrl: 'https://cdn.example/b.jpg', afterUrl: 'https://cdn.example/a.jpg', alt: 'Pair 1' },
        ],
      },
    })

    const first = (await productDetail(slug))?.portfolio
    expect(first).toEqual({
      tabs: [
        { kind: 'details', locale: 'mn', bodyHtml: '<p><strong>Барилт</strong></p>' },
        { kind: 'ingredients', locale: 'en', bodyHtml: '<p>AQUA</p>' },
      ],
      explainers: [{ locale: 'en', title: 'What is it?', bodyHtml: '<p>Great</p>' }],
      features: [
        {
          locale: 'mn',
          title: 'Хүчтэй',
          bodyHtml: '<p>Өдөржин</p>',
          iconSvg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
        },
      ],
      styles: [
        {
          locale: 'en',
          title: 'Slick Back',
          bodyHtml: '<p>Smooth</p>',
          imageUrl: 'https://cdn.example/style.jpg',
          linkUrl: 'https://brand.example/guide',
        },
      ],
      comparisons: [
        { beforeUrl: 'https://cdn.example/b.jpg', afterUrl: 'https://cdn.example/a.jpg', alt: 'Pair 1' },
      ],
    })

    // Replace-all semantics: saving a smaller set removes previous rows cleanly.
    await setProductPortfolio({
      data: {
        slug,
        tabs: [{ kind: 'details', locale: 'en', bodyHtml: '<p>Updated</p>' }],
        explainers: [],
        features: [],
        styles: [],
        comparisons: [],
      },
    })

    const second = (await productDetail(slug))?.portfolio
    expect(second).toEqual({
      tabs: [{ kind: 'details', locale: 'en', bodyHtml: '<p>Updated</p>' }],
      explainers: [],
      features: [],
      styles: [],
      comparisons: [],
    })

    // Invalid iconSvg (not starting with <svg) is rejected.
    expect(() =>
      setProductPortfolio({
        data: {
          slug,
          tabs: [],
          explainers: [],
          features: [{ locale: 'en', title: 'Bad', iconSvg: '<div>nope</div>' }],
          styles: [],
          comparisons: [],
        },
      }),
    ).toThrow()
  })
})
