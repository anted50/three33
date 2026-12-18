import { Link } from '@tanstack/react-router'
import { cn } from '~/lib/utils'
import { formatMnt } from '~/lib/money'
import { sizeSuffix } from '~/lib/product-name'
import { cdnImageUrl } from '~/lib/cdn-image'
import type { ProductCard as ProductCardData } from '~/lib/server/products/queries'

/** The card is at most ~360px wide; at 2x that is 720. */
const CARD_IMAGE_WIDTH_PX = 720

/**
 * The shop's product grid: two columns on a phone, then three, then four.
 * Pass `className` to change it for one view (the grouped listing runs one
 * row per product on a phone).
 */
export function ProductGrid({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-x-2.5 gap-y-3 pb-10 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-6 xl:grid-cols-4',
        className,
      )}
      {...props}
    />
  )
}

/** Placeholder until product photography arrives from the client. */
export function ImagePlaceholder({ name, className }: { name: string; className?: string }) {
  return (
    <span
      className={cn(
        'px-2 text-center text-2xs font-semibold tracking-widest text-faint uppercase',
        className,
      )}
    >
      {name}
    </span>
  )
}

/**
 * A small − n + stepper. Breathing room before the buy bar: it sat directly
 * against the button, so "how many" and "buy it" read as one control, and on
 * a phone the sticky bar overlaps anything flush against it. A stepper inside
 * a cart line (`size="sm"`) is not above a buy bar, so it drops that margin.
 */
export function QtyStepper({
  qty,
  size = 'md',
  decDisabled,
  incDisabled,
  onDec,
  onInc,
  className,
}: {
  qty: number
  size?: 'md' | 'sm'
  decDisabled: boolean
  incDisabled: boolean
  onDec: () => void
  onInc: () => void
  className?: string
}) {
  const step = cn(
    'bg-background text-xl disabled:cursor-not-allowed disabled:text-line-strong',
    size === 'sm' ? 'size-9' : 'size-11',
  )
  return (
    <div
      className={cn(
        'inline-flex items-center overflow-hidden rounded-lg border border-border',
        size === 'sm' ? 'mb-0' : 'mb-7 lg:mb-5',
        className,
      )}
    >
      <button type="button" className={step} onClick={onDec} disabled={decDisabled} aria-label="Хасах">
        −
      </button>
      <span className={cn('text-center tabular-nums', size === 'sm' ? 'min-w-9' : 'min-w-11')}>{qty}</span>
      <button type="button" className={step} onClick={onInc} disabled={incDisabled} aria-label="Нэмэх">
        +
      </button>
    </div>
  )
}

/**
 * On a phone the buy action stays pinned; on desktop it sits inline in the
 * right-hand column, as in the Figma frame.
 *
 * `buybar` carries no styles: it is a marker class that layout.tsx's
 * back-to-top button finds with `body:has(.buybar)` to lift itself above the
 * pinned bar on phones. Keep it.
 */
export const buybarClass =
  'buybar sticky bottom-0 z-15 -mx-(--gutter) flex items-center gap-2.5 border-t border-border bg-white/95 px-(--gutter) pt-2.5 pb-[calc(--spacing(2.5)+var(--safe-bottom))] backdrop-blur-sm lg:static lg:mx-0 lg:border-t-0 lg:bg-transparent lg:p-0 lg:backdrop-blur-none'

/**
 * Only marks stock when it is a problem.
 *
 * "Бэлэн" on every card was noise — in a shop that stocks what it lists, "in
 * stock" is the default and says nothing. "Дууссан" stays, because that is the
 * one state worth interrupting for: without it a customer clicks into a
 * product, picks a size, and only then finds they cannot buy it.
 */
export function StockPill({ stock }: { stock: number }) {
  if (stock > 0) return null

  return (
    <span className="rounded-lg border border-danger-line px-2 py-0.5 text-3xs tracking-wider whitespace-nowrap text-danger uppercase">
      Дууссан
    </span>
  )
}

/**
 * Sold-out flag laid over the photo, top right.
 *
 * On the image rather than beside the price because that is where the eye
 * already is when scanning a grid — a tag down in the metadata row competes
 * with the price for the same glance.
 *
 * Red here and nowhere near the buy button, which is why the primary action
 * is black — a red badge and a red button on the same screen compete for the
 * same "look at me". `z-1` keeps it above the image, including while it
 * scales on hover.
 */
function SoldOutFlag({ stock }: { stock: number }) {
  if (stock > 0) return null
  return (
    <span className="absolute top-2 right-2 z-1 rounded-lg bg-brand px-2 py-1 text-3xs leading-snug font-bold tracking-wider whitespace-nowrap text-white">
      Дууссан
    </span>
  )
}

/**
 * `rowOnPhone`: below 640px lay the card out as a row, photo left and name
 * and price stacked to the right. The grouped listing uses it, where the
 * category rail already eats into the width and a 2-up grid of cards in what
 * is left is cramped.
 */
export function ProductCard({
  product,
  rowOnPhone = false,
}: {
  product: ProductCardData
  rowOnPhone?: boolean
}) {
  const soldOut = product.totalStock <= 0

  /*
   * Sold out gets no hover image: the dimmed packshot is the message, and a bright
   * hairstyle shot on hover would contradict it.
   */
  const hoverUrl = product.imageUrl && product.hoverImageUrl && !soldOut ? cdnImageUrl(product.hoverImageUrl, CARD_IMAGE_WIDTH_PX) : null

  /*
   * Hover is a pointer-only affordance; Tailwind's `hover:` already applies
   * only on devices that can hover, so a phone never gets a stuck hover
   * state after a tap. The card lifts a little; the photo scales, not the
   * tile, so the rounded corner stays put.
   */
  return (
    <Link
      to="/products/$slug"
      params={{ slug: product.slug }}
      className={cn(
        'group flex flex-col overflow-hidden rounded-md border border-border bg-background shadow-card transition duration-200 hover:-translate-y-0.5 hover:border-faint hover:shadow-card-hover focus-visible:outline-offset-3 motion-reduce:transition-none motion-reduce:hover:translate-y-0',
        rowOnPhone && 'max-sm:flex-row max-sm:items-center max-sm:gap-3',
      )}
    >
      <div
        className={cn(
          'relative grid aspect-square place-items-center overflow-hidden bg-background',
          rowOnPhone && 'max-sm:mb-0 max-sm:w-21 max-sm:flex-none',
        )}
      >
        {product.imageUrl ? (
          // Sold out: dim the photo so the state is legible at a glance across
          // a grid, before anyone reads the flag. The <img> is dimmed rather
          // than the tile overlaid, so the red flag on top keeps its full
          // contrast. A dimmed photo does not brighten on hover.
          <img
            src={product.imageUrl}
            alt={product.name}
            className={cn(
              'transition-transform duration-300 group-hover:scale-104 motion-reduce:transition-none motion-reduce:group-hover:scale-100',
              soldOut &&
                'grayscale-55 brightness-72 group-hover:grayscale-45 group-hover:brightness-78',
            )}
          />
        ) : (
          <ImagePlaceholder name={product.name} />
        )}
        {hoverUrl && (
          // The brand's own hover, laid over the packshot: the hairstyle the
          // product makes (or its swatch). Empty alt: the link names the product.
          //
          // `hidden` until the device can hover. A lazy image that is
          // display:none is never fetched, so phones, which cannot show it
          // anyway, do not download ~100 KB per styler.
          <img
            src={hoverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="pointer-events-none absolute inset-0 hidden size-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 motion-reduce:transition-none [@media(hover:hover)]:block"
          />
        )}
        <SoldOutFlag stock={product.totalStock} />
      </div>

      {/* Its own wrapper so the mobile grouped-view layout (image left, this
          stacked to the right) can flex the card as a row without name and
          price scattering into separate columns. */}
      <div
        className={cn(
          'border-t border-border px-3.5 pt-3 pb-3.5',
          rowOnPhone && 'max-sm:min-w-0 max-sm:border-t-0 max-sm:py-2.5 max-sm:pr-3 max-sm:pl-0',
        )}
      >
        <div className="mb-1.5 text-base font-medium transition-colors group-hover:text-brand">
          {product.name}
          {sizeSuffix(product.name, product.size)}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Sold out: the price is still worth showing, but it is not an offer. */}
          <span
            className={cn(
              'text-base font-semibold tabular-nums',
              soldOut && 'text-muted-foreground',
            )}
          >
            {formatMnt(product.fromPrice)}
          </span>
        </div>
      </div>
    </Link>
  )
}
