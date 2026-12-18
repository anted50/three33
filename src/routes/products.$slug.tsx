import { useState } from 'react'
import { usePostHog } from '@posthog/react'
import {
  createFileRoute,
  Link,
  notFound,
  useRouter,
} from '@tanstack/react-router'
import { Breadcrumbs } from '~/components/breadcrumbs'
import { assert } from '~/lib/assert'
import { Page, WRAP } from '~/components/layout'
import { useCartDrawer } from '~/components/cart-drawer'
import {
  buybarClass,
  ImagePlaceholder,
  ProductCard,
  ProductGrid,
  QtyStepper,
  StockPill,
} from '~/components/product-card'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { PortfolioSections, PortfolioTabs, sectionTitleClass } from '~/components/product-portfolio'
import { cdnImageUrl, cdnSrcSet } from '~/lib/cdn-image'
import { cn } from '~/lib/utils'
import { formatMnt } from '~/lib/money'
import { toDescriptionHtml } from '~/lib/product-description'
import { addToCart } from '~/lib/server/cart/cart'
import {
  getProduct,
  listProducts,
  type ProductCard as ProductCardData,
} from '~/lib/server/products/queries'

/** How many same-category products the page suggests under the description. */
const RELATED_LIMIT = 4

export const Route = createFileRoute('/products/$slug')({
  loader: async ({ params }) => {
    const product = await getProduct({ data: { slug: params.slug } })
    if (!product) throw notFound()

    // Same category, most units sold first (ties keep catalogue order), this
    // product left out. A category is a handful of products, so trimming
    // here is cheaper than another query shape.
    const related = product.categorySlug
      ? (
          await listProducts({
            data: { category: product.categorySlug, sort: 'bestseller' },
          })
        )
          .filter((card) => card.slug !== product.slug)
          .slice(0, RELATED_LIMIT)
      : []

    return { ...product, related }
  },
  component: ProductDetail,
  notFoundComponent: () => (
    <Page>
      <div className={WRAP}>
        <p className="py-14 text-center text-muted-foreground">
          Бүтээгдэхүүн олдсонгүй. <Link to="/products">Бүгдийг үзэх</Link>
        </p>
      </div>
    </Page>
  ),
})

type Product = NonNullable<Awaited<ReturnType<typeof getProduct>>> & {
  related: ProductCardData[]
}
type Variant = Product['variants'][number]

const labelClass = 'mb-2 text-2xs tracking-wider text-muted-foreground uppercase'

/**
 * Keyed by slug so a tap on a "Recommended" card — same route, new product —
 * starts the page fresh. Without the key React keeps the component, and the
 * old product's size, quantity and photo index carry over to the new one.
 */
function ProductDetail() {
  const product = Route.useLoaderData()
  return <ProductPage key={product.slug} product={product} />
}

function ProductPage({ product }: { product: Product }) {
  // Default to the first variant that is actually buyable, so the buy button
  // isn't disabled on arrival just because the cheapest size sold out.
  const [variantId, setVariantId] = useState(
    () =>
      (product.variants.find((v) => v.stockQty > 0) ?? product.variants[0])?.id,
  )
  const variant =
    product.variants.find((v) => v.id === variantId) ?? product.variants[0]

  const description = toDescriptionHtml(product.description)

  if (!variant) {
    return (
      <Page>
        <div className={WRAP}>
          <p className="py-14 text-center text-muted-foreground">Энэ бүтээгдэхүүн одоогоор борлуулалтад алга.</p>
        </div>
      </Page>
    )
  }

  return (
    <Page>
      <div className={WRAP}>
        <ProductCrumbs product={product} />

        <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-12">
          <ProductGallery product={product} />

          <BuyBox
            product={product}
            variant={variant}
            onPickVariant={setVariantId}
          />

          {description && (
            <div className="mt-8 border-t border-border py-8 text-ink-soft lg:col-span-full">
              {/* Sanitised by lib/rich-text on the way in and again here, so
                  a description written before the editor existed — or saved
                  by an older build — still can't inject anything. */}
              <div
                className="rich-text"
                dangerouslySetInnerHTML={{ __html: description }}
              />
              <p className="mt-6 text-sm text-muted-foreground">SKU: {variant.sku}</p>
            </div>
          )}
        </div>

        <PortfolioSections portfolio={product.portfolio} name={product.name} />

        <section className="border-t border-border pt-8">
          <Button asChild variant="outline" className="w-auto gap-2.5">
            <Link to="/products">
              <span aria-hidden>←</span> Бүх бүтээгдэхүүн
            </Link>
          </Button>

          {product.related.length > 0 && (
            <>
              {/* A section title, not a label: clearly bigger than the card
                  names under it, and well clear of the hero above. The short
                  red rule under it makes it read as the head of what follows
                  rather than one more line above the grid. */}
              <div className="flex items-baseline justify-between gap-3 pt-10 pb-4.5 lg:pt-16 lg:pb-7">
                <h2 className={sectionTitleClass}>
                  Recommended
                </h2>
              </div>
              <ProductGrid>
                {product.related.map((card) => (
                  <ProductCard key={card.slug} product={card} />
                ))}
              </ProductGrid>
            </>
          )}
        </section>
      </div>
    </Page>
  )
}

function ProductCrumbs({ product }: { product: Product }) {
  return (
    <Breadcrumbs
      withSearch={false}
      trail={[
        <Link to="/">Нүүр</Link>,
        <Link to="/products">Бүтээгдэхүүн</Link>,
        ...(product.categorySlug
          ? [
              <Link
                to="/products"
                search={{ category: product.categorySlug }}
              >
                {product.categoryName}
              </Link>,
            ]
          : []),
      ]}
      current={product.name}
    />
  )
}

type GalleryItem =
  | { kind: 'image'; url: string; alt: string | null }
  | { kind: 'video'; url: string; posterUrl: string; alt: string | null }

/**
 * Our packshots first, then the brand's gallery: its headshots, hairstyle
 * tiles, videos and pack angles. The brand's first photo is its own packshot,
 * so it is left out when we have ours.
 */
function galleryItemsOf(product: Product): GalleryItem[] {
  const ours: GalleryItem[] = product.images.map((image) => ({ kind: 'image', url: image.url, alt: image.alt }))
  const brand = ours.length > 0 ? product.portfolio.gallery.slice(1) : product.portfolio.gallery
  return [...ours, ...brand]
}

/** The main photo is at most half of a 1280px page, so 1400px covers 2x screens. */
const GALLERY_WIDTHS_PX = [600, 1000, 1400] as const
const GALLERY_THUMB_WIDTH_PX = 160

/**
 * The gallery is product-wide: every image is browsable, and picking a size
 * never swaps the photo out from under you.
 */
function ProductGallery({ product }: { product: Product }) {
  const items = galleryItemsOf(product)
  const [itemIndex, setItemIndex] = useState(0)
  const active = items[itemIndex] ?? items[0]

  return (
    <div className="mb-5 lg:mb-0">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-lg bg-surface">
        {active === undefined ? (
          <ImagePlaceholder name={product.name} />
        ) : active.kind === 'video' ? (
          // Only rendered once picked, so nothing of the video loads before
          // that; picking it is the request to play.
          <video
            key={active.url}
            src={active.url}
            poster={cdnImageUrl(active.posterUrl, 1000)}
            aria-label={active.alt ?? product.name}
            controls
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            className="size-full object-contain"
          />
        ) : (
          <img
            key={active.url}
            src={cdnImageUrl(active.url, 1000)}
            srcSet={cdnSrcSet(active.url, GALLERY_WIDTHS_PX)}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt={active.alt ?? product.name}
            className="size-full object-contain"
          />
        )}
      </div>

      {/* Thumbs scroll sideways on narrow screens rather than wrapping into a
          tall block that pushes the price below the fold. */}
      {items.length > 1 && (
        <div className="mt-2.5 flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((item, index) => (
            <button
              key={`${item.url}-${index}`}
              type="button"
              className={cn(
                'relative aspect-square w-16 flex-none overflow-hidden rounded-md border border-transparent bg-surface p-0 transition duration-200 hover:opacity-100',
                index === itemIndex ? 'border-ink opacity-100' : 'opacity-65',
              )}
              data-active={index === itemIndex}
              aria-label={item.kind === 'video' ? `Видео ${index + 1}` : `Зураг ${index + 1}`}
              onClick={() => setItemIndex(index)}
            >
              <img
                src={cdnImageUrl(item.kind === 'video' ? item.posterUrl : item.url, GALLERY_THUMB_WIDTH_PX)}
                alt=""
                loading="lazy"
                className={cn('size-full', item.kind === 'video' ? 'object-cover' : 'object-contain')}
              />
              {item.kind === 'video' && (
                <span aria-hidden className="absolute inset-0 grid place-items-center bg-ink/25 text-white">
                  <svg viewBox="0 0 24 24" className="size-6 drop-shadow" fill="currentColor">
                    <path d="M8 5.5v13l11-6.5z" />
                  </svg>
                </span>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Name, price, size and quantity, and the button that adds to the cart. */
function BuyBox({
  product,
  variant,
  onPickVariant,
}: {
  product: Product
  variant: Variant
  onPickVariant: (variantId: string) => void
}) {
  const [qty, setQty] = useState(1)
  const max = Math.max(variant.stockQty, 0)
  const soldOut = max === 0

  return (
    <div>
      <h1 className="mb-2.5 text-4xl lg:text-6xl">{product.name}</h1>
      <StockPill stock={max} />

      <p className="my-3.5 text-4xl font-semibold tabular-nums">
        {formatMnt(variant.price)}
        {variant.compareAtPrice ? (
          <span className="ml-2 text-md font-normal text-muted-foreground line-through">
            {formatMnt(variant.compareAtPrice)}
          </span>
        ) : null}
      </p>

      {product.variants.length > 1 && (
        <>
          <p className={labelClass}>Хэмжээ</p>
          <div className="mb-5 flex flex-wrap gap-2">
            {product.variants.map((v) => (
              <button
                key={v.id}
                type="button"
                className={cn(
                  // Matches the category chips: almost square, not quite.
                  'min-h-11 min-w-14 rounded-lg border border-border bg-background px-3.5 text-base transition-colors disabled:cursor-not-allowed disabled:text-line-strong disabled:line-through',
                  v.id === variant.id
                    ? 'border-brand font-semibold text-brand ring-1 ring-brand ring-inset'
                    : 'hover:not-disabled:border-brand hover:not-disabled:text-brand',
                )}
                data-active={v.id === variant.id}
                disabled={v.stockQty === 0}
                onClick={() => {
                  onPickVariant(v.id)
                  setQty(1)
                }}
              >
                {v.size ?? v.sku}
              </button>
            ))}
          </div>
        </>
      )}

      <p className={labelClass}>Тоо ширхэг</p>
      <QtyStepper
        qty={qty}
        decDisabled={qty <= 1 || soldOut}
        incDisabled={qty >= max || soldOut}
        onDec={() => setQty((q) => Math.max(1, q - 1))}
        onInc={() => setQty((q) => Math.min(max, q + 1))}
      />

      <AddToCart product={product} variant={variant} qty={qty} soldOut={soldOut} />

      <PortfolioTabs tabs={product.portfolio.tabs} />
    </div>
  )
}

/**
 * Adds and opens the drawer instead of navigating away — you stay on the
 * product you were looking at. The error, if any, shows above the button.
 */
function AddToCart({
  product,
  variant,
  qty,
  soldOut,
}: {
  product: Product
  variant: Variant
  qty: number
  soldOut: boolean
}) {
  const posthog = usePostHog()
  const router = useRouter()
  const { openCart } = useCartDrawer()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add() {
    if (adding) return
    assert(qty >= 1, 'at least one unit is added')
    setError(null)
    setAdding(true)
    try {
      await addToCart({ data: { variantId: variant.id, qty } })
      posthog?.capture('product_added_to_cart', {
        product_slug: product.slug,
        quantity: qty,
        unit_price: variant.price,
        variant_id: variant.id,
      })
      // Invalidate so the header badge picks up the new count.
      await router.invalidate()
      openCart()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Нэмэхэд алдаа гарлаа')
    } finally {
      setAdding(false)
    }
  }

  return (
    <>
      {error && <Alert className="mb-3">{error}</Alert>}

      <div className={buybarClass}>
        <Button
          type="button"
          disabled={soldOut || adding}
          onClick={() => void add()}
        >
          {soldOut
            ? 'Дууссан'
            : adding
              ? 'Нэмж байна…'
              : 'Сагсанд нэмэх'}
        </Button>
      </div>
    </>
  )
}
