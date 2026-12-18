import { createFileRoute, Link } from '@tanstack/react-router'
import { z } from 'zod'
import { Breadcrumbs } from '~/components/breadcrumbs'
import { HolidayBanner } from '~/components/holiday-banner'
import { Page, WRAP } from '~/components/layout'
import { ProductCard, ProductGrid } from '~/components/product-card'
import { ProductGroups } from '~/components/product-groups'
import {
  listCategories,
  listGroupedProducts,
  listProducts,
  type ProductCard as ProductCardData,
} from '~/lib/server/products/queries'
import { cn } from '~/lib/utils'

/** A plain note in a row of its own: big enough to read, and set well apart from the header above and the content below. */
const crumbsNote = 'pt-5 pb-6 text-base text-muted-foreground lg:pt-7 lg:pb-9'

/** Filter state lives in the URL, so a filtered or searched list is shareable. */
const searchSchema = z.object({
  category: z.string().max(64).optional(),
  q: z.string().max(64).optional(),
  sort: z.enum(['featured', 'new', 'bestseller']).optional(),
})

export const Route = createFileRoute('/products/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({
    category: search.category,
    q: search.q,
    sort: search.sort,
  }),
  loader: async ({ deps }) => {
    // Plain "/products", no filter — the grouped rail view. A category or a
    // search narrows it to one flat, filtered list instead, same as before.
    if (!deps.category && !deps.q) {
      return { mode: 'grouped' as const, groups: await listGroupedProducts() }
    }

    // Independent reads, so side by side rather than one after the other.
    const [categories, products] = await Promise.all([
      listCategories(),
      listProducts({
        data: { category: deps.category, q: deps.q, sort: deps.sort },
      }),
    ])
    return { mode: 'flat' as const, categories, products }
  },
  component: Listing,
})

function Listing() {
  const data = Route.useLoaderData()

  return (
    <Page>
      {/* Seasonal, full bleed above everything else: see holiday-banner.tsx. */}
      <HolidayBanner />
      {data.mode === 'grouped' ? (
        <div className={WRAP}>
          <Breadcrumbs
            withSearch
            trail={[<Link to="/">Нүүр</Link>]}
            current="Бүтээгдэхүүн"
          />
          <ProductGroups groups={data.groups} />
        </div>
      ) : (
        <FlatListing categories={data.categories} products={data.products} />
      )}
    </Page>
  )
}

function FlatListing({
  categories,
  products,
}: {
  categories: Array<{ slug: string; nameMn: string; nameEn: string }>
  products: ProductCardData[]
}) {
  const { category, q } = Route.useSearch()
  const active = categories.find((c) => c.slug === category)
  // A search or a known category is a step under the catalogue. A category
  // slug that matches nothing (an old or mistyped link) has no name of its
  // own, so the page is the catalogue itself, not "Бүтээгдэхүүн › Бүтээгдэхүүн".
  const narrowed = q ? `"${q}" хайлт` : active ? active.nameMn : null

  return (
    <div className={WRAP}>
      {narrowed === null ? (
        <Breadcrumbs withSearch trail={[<Link to="/">Нүүр</Link>]} current="Бүтээгдэхүүн" />
      ) : (
        <Breadcrumbs
          withSearch
          trail={[
            <Link to="/">Нүүр</Link>,
            <Link to="/products" search={{}}>
              Бүтээгдэхүүн
            </Link>,
          ]}
          current={narrowed}
        />
      )}

      {/*
        No search field of its own: Breadcrumbs above brings it, under the
        trail on a phone and beside it from 900px.
      */}

      {products.length === 0 ? (
        <div className="py-14 text-center text-muted-foreground">
          {q ? (
            <>
              <p>
                <strong>"{q}"</strong> хайлтад тохирох бүтээгдэхүүн олдсонгүй.
              </p>
              <p className={cn(crumbsNote, 'mt-3')}>
                Өөр үг оруулах, эсвэл{' '}
                <Link to="/products" search={{}}>
                  бүх бүтээгдэхүүнийг үзэх
                </Link>
                .
              </p>
            </>
          ) : (
            <p>Энэ ангилалд бүтээгдэхүүн олдсонгүй.</p>
          )}
        </div>
      ) : (
        <>
          <p className={crumbsNote}>
            {products.length} бүтээгдэхүүн
            {q ? `, "${q}" хайлтаар` : ''}
          </p>
          <ProductGrid>
            {products.map((product) => (
              <ProductCard key={product.slug} product={product} />
            ))}
          </ProductGrid>
        </>
      )}
    </div>
  )
}
