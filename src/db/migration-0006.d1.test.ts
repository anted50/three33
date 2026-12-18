import { readdirSync, readFileSync } from 'node:fs'
import { afterAll, describe, expect, it } from 'vitest'
import { getPlatformProxy } from 'wrangler'

/**
 * Verifies migration 0006 carries every piece of brand portfolio data over
 * from product_media into products.hover_image_url, product_comparisons,
 * product_content.image_url and product_images before dropping product_media.
 *
 * Uses its own in-memory D1 proxy rather than the shared binding from
 * src/test/d1-setup.ts, because that binding already has every migration
 * applied and we need to seed rows in the 0005 schema first.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function applyMigrationFile(d1: D1Database, file: string): Promise<void> {
  const statements = readFileSync(`drizzle/${file}`, 'utf8')
    .split('--> statement-breakpoint')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const statement of statements) {
    await d1.prepare(statement).run()
  }
}

describe('migration 0006 (portfolio cleanup)', () => {
  const disposers: Array<() => Promise<void>> = []

  afterAll(async () => {
    for (const dispose of disposers) await dispose()
  })

  it('migrates gallery, hover, before/after and style media into the new schema before dropping product_media', async () => {
    const proxy = await getPlatformProxy<{ DB: D1Database }>({
      persist: false,
      remoteBindings: false,
      envFiles: [],
    })
    disposers.push(() => proxy.dispose())
    const d1 = proxy.env.DB

    const files = readdirSync('drizzle')
      .filter((f) => f.endsWith('.sql'))
      .sort()
    const pre0006 = files.filter((f) => f < '0006_')
    const migration0006 = files.find((f) => f.startsWith('0006_'))
    expect(migration0006).toBeDefined()

    for (const file of pre0006) await applyMigrationFile(d1, file)

    // Product A has two own product_images; Product B has none.
    const productA = '11111111-1111-4111-8111-111111111111'
    const productB = '22222222-2222-4222-8222-222222222222'
    await d1
      .prepare('INSERT INTO products (id, slug, name_mn, name_en, status) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)')
      .bind(productA, 'prod-a', 'Prod A', 'Prod A', 'active', productB, 'prod-b', 'Prod B', 'Prod B', 'active')
      .run()

    // Own images on Product A (sort_order 1 and 2).
    const ownImg1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1'
    const ownImg2 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2'
    await d1
      .prepare('INSERT INTO product_images (id, product_id, url, alt, sort_order) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)')
      .bind(
        ownImg1,
        productA,
        '/products/prod-a.webp',
        'Own packshot',
        1,
        ownImg2,
        productA,
        'https://cdn.example/files/Detail-Shot.JPG?v=1',
        'Own detail',
        2,
      )
      .run()

    const styleMediaId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'
    const mediaRows: Array<[string, string, string, string, string, string | null, string | null, string, number, string]> = [
      // Product A gallery:
      // 0: packshot (skipped because A has own images)
      ['m-a-g0', productA, 'gallery', 'image', 'https://cdn.brand/packshot.jpg', null, 'Brand pack', 'all', 0, 'https://brand/a'],
      // 1: duplicate by filename with different host, case and query (skipped)
      ['m-a-g1', productA, 'gallery', 'image', 'https://other.cdn/x/detail-shot.jpg?v=99&width=800', null, 'Dup', 'all', 1, 'https://brand/a'],
      // 2: new brand photo (kept -> sort_order 3)
      ['m-a-g2', productA, 'gallery', 'image', 'https://cdn.brand/lifestyle.jpg?v=2', null, 'Lifestyle', 'all', 2, 'https://brand/a'],
      // 3: desktop video + mobile still at same sort_order (video kept -> sort_order 4, mobile still skipped)
      ['m-a-g3v', productA, 'gallery', 'video', 'https://cdn.brand/clip.mp4', 'https://cdn.brand/clip.jpg', 'How to apply', 'desktop', 3, 'https://brand/a'],
      ['m-a-g3m', productA, 'gallery', 'image', 'https://cdn.brand/clip.jpg', null, 'How to apply', 'mobile', 3, 'https://brand/a'],
      // Hover (two rows: lowest sort_order wins)
      ['m-a-h2', productA, 'hover', 'image', 'https://cdn.brand/hover-later.webp', null, null, 'desktop', 2, 'https://brand/a'],
      ['m-a-h1', productA, 'hover', 'image', 'https://cdn.brand/hover-first.webp', null, null, 'desktop', 1, 'https://brand/a'],
      // Before/after pair at sort_order 1, plus an unpaired before at sort_order 2
      ['m-a-b1', productA, 'before', 'image', 'https://cdn.brand/before-1.jpg', null, 'Before/after look', 'all', 1, 'https://brand/a'],
      ['m-a-a1', productA, 'after', 'image', 'https://cdn.brand/after-1.jpg', null, 'After alt', 'all', 1, 'https://brand/a'],
      ['m-a-b2', productA, 'before', 'image', 'https://cdn.brand/orphan-before.jpg', null, 'Orphan', 'all', 2, 'https://brand/a'],
      // Style image referenced by product_content
      [styleMediaId, productA, 'style', 'image', 'https://cdn.brand/style-card.jpg', null, 'Loose look', 'all', 0, 'https://brand/a'],

      // Product B (no own images): packshot at sort_order 0 MUST be kept
      ['m-b-g0', productB, 'gallery', 'image', 'https://cdn.brand/b-pack.jpg', null, 'B pack', 'all', 0, 'https://brand/b'],
      ['m-b-g1', productB, 'gallery', 'image', 'https://cdn.brand/b-extra.jpg', null, 'B extra', 'all', 1, 'https://brand/b'],
    ]

    for (const row of mediaRows) {
      await d1
        .prepare(
          'INSERT INTO product_media (id, product_id, role, kind, url, poster_url, alt, viewport, sort_order, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .bind(...row)
        .run()
    }

    await d1
      .prepare(
        'INSERT INTO product_content (id, product_id, kind, locale, title, body_html, icon_svg, media_id, link_url, sort_order, source_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .bind(
        'c-style',
        productA,
        'style',
        'en',
        'Textured Crop',
        '<p>Matte finish</p>',
        null,
        styleMediaId,
        'https://brand/guide',
        0,
        'https://brand/a',
        'c-feature',
        productA,
        'feature',
        'en',
        'Strong Hold',
        '<p>All day</p>',
        '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
        null,
        null,
        0,
        'https://brand/a',
      )
      .run()

    // Apply migration 0006.
    await applyMigrationFile(d1, migration0006!)

    // 1. product_media table is gone.
    const mediaTable = await d1
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'product_media'")
      .first()
    expect(mediaTable).toBeNull()

    // 2. products.hover_image_url
    const hoverRows = await d1
      .prepare('SELECT id, hover_image_url FROM products ORDER BY id')
      .all<{ id: string; hover_image_url: string | null }>()
    expect(hoverRows.results).toEqual([
      { id: productA, hover_image_url: 'https://cdn.brand/hover-first.webp' },
      { id: productB, hover_image_url: null },
    ])

    // 3. product_comparisons
    const comparisons = await d1
      .prepare('SELECT id, product_id, before_url, after_url, alt, sort_order FROM product_comparisons ORDER BY sort_order')
      .all<{ id: string; product_id: string; before_url: string; after_url: string; alt: string | null; sort_order: number }>()
    expect(comparisons.results).toEqual([
      {
        id: expect.stringMatching(UUID_RE),
        product_id: productA,
        before_url: 'https://cdn.brand/before-1.jpg',
        after_url: 'https://cdn.brand/after-1.jpg',
        alt: 'Before/after look',
        sort_order: 1,
      },
    ])

    // 4. product_content carries image_url from media_id and drops media_id & source_url
    const contentRows = await d1
      .prepare('SELECT id, product_id, kind, locale, title, body_html, icon_svg, image_url, link_url, sort_order FROM product_content ORDER BY id')
      .all()
    expect(contentRows.results).toEqual([
      {
        id: 'c-feature',
        product_id: productA,
        kind: 'feature',
        locale: 'en',
        title: 'Strong Hold',
        body_html: '<p>All day</p>',
        icon_svg: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>',
        image_url: null,
        link_url: null,
        sort_order: 0,
      },
      {
        id: 'c-style',
        product_id: productA,
        kind: 'style',
        locale: 'en',
        title: 'Textured Crop',
        body_html: '<p>Matte finish</p>',
        icon_svg: null,
        image_url: 'https://cdn.brand/style-card.jpg',
        link_url: 'https://brand/guide',
        sort_order: 0,
      },
    ])

    // 5. product_images for Product A (own images preserved + new photo + video; packshot, duplicate, mobile still skipped)
    const imagesA = await d1
      .prepare('SELECT id, kind, url, poster_url, alt, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order')
      .bind(productA)
      .all()
    expect(imagesA.results).toEqual([
      { id: ownImg1, kind: 'image', url: '/products/prod-a.webp', poster_url: null, alt: 'Own packshot', sort_order: 1 },
      { id: ownImg2, kind: 'image', url: 'https://cdn.example/files/Detail-Shot.JPG?v=1', poster_url: null, alt: 'Own detail', sort_order: 2 },
      { id: expect.stringMatching(UUID_RE), kind: 'image', url: 'https://cdn.brand/lifestyle.jpg?v=2', poster_url: null, alt: 'Lifestyle', sort_order: 3 },
      { id: expect.stringMatching(UUID_RE), kind: 'video', url: 'https://cdn.brand/clip.mp4', poster_url: 'https://cdn.brand/clip.jpg', alt: 'How to apply', sort_order: 4 },
    ])

    // 6. product_images for Product B (no own images -> packshot kept)
    const imagesB = await d1
      .prepare('SELECT id, kind, url, poster_url, alt, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order')
      .bind(productB)
      .all()
    expect(imagesB.results).toEqual([
      { id: expect.stringMatching(UUID_RE), kind: 'image', url: 'https://cdn.brand/b-pack.jpg', poster_url: null, alt: 'B pack', sort_order: 0 },
      { id: expect.stringMatching(UUID_RE), kind: 'image', url: 'https://cdn.brand/b-extra.jpg', poster_url: null, alt: 'B extra', sort_order: 1 },
    ])

    // 7. New CHECK constraints are active after the table renames.
    await expect(
      d1
        .prepare("INSERT INTO product_images (id, product_id, kind, url, poster_url) VALUES ('bad-1', ?, 'image', '/x.jpg', '/p.jpg')")
        .bind(productA)
        .run(),
    ).rejects.toThrow()
    await expect(
      d1
        .prepare("INSERT INTO product_content (id, product_id, kind, locale) VALUES ('bad-2', ?, 'details', 'fr')")
        .bind(productA)
        .run(),
    ).rejects.toThrow()
  })
})
