import { useEffect, useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDown, PhoneIcon } from './booking/icons'
import { InstagramIcon } from './site-icons'
import { Logo } from './logo'
import { CopiedIcon, CopyIcon, usePhoneCopy } from './phone-copy'
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from './ui/sheet'
import { SHOP } from '~/lib/booking/shop'
import { listCategories } from '~/lib/server/products/queries'
import { cn } from '~/lib/utils'

type Category = { slug: string; nameMn: string }

/**
 * The categories, fetched once per page load on the menu's first opening
 * and kept for every later one, so the menu costs nothing on a page where it
 * is never opened. A failed fetch is forgotten, so the next opening tries
 * again.
 */
let categoriesRequest: Promise<Category[]> | null = null

function loadCategories(): Promise<Category[]> {
  if (categoriesRequest === null) {
    categoriesRequest = listCategories().catch((error: unknown) => {
      categoriesRequest = null
      throw error
    })
  }
  return categoriesRequest
}

/** null while loading, 'failed' if the fetch did. */
function useCategories(open: boolean): Category[] | null | 'failed' {
  const [categories, setCategories] = useState<Category[] | null | 'failed'>(null)
  useEffect(() => {
    if (!open || Array.isArray(categories)) return
    let live = true
    loadCategories().then(
      (rows) => live && setCategories(rows),
      () => live && setCategories('failed'),
    )
    return () => {
      live = false
    }
  }, [open, categories])
  return categories
}

/**
 * Every label in the menu: caps in the site's own mono, as the header's
 * booking button is set. A condensed display face was tried and dropped:
 * its Mongolian Cyrillic (Ү, Ө) read badly. The page the visitor is on
 * turns red (TanStack marks its link data-status="active").
 */
const LABEL =
  'leading-snug tracking-wider text-ink uppercase transition-colors hover:text-ink-soft data-[status=active]:text-brand'

/**
 * A top-level row, a hairline under it. Indented by the gutter on both
 * sides, as the reference has it, so the rules stop short of the panel's
 * edges.
 */
const ROW = cn(LABEL, 'flex min-h-14 w-full items-center gap-3 border-b border-border py-2 text-left text-lg font-semibold')

/**
 * A category under "Бүтээгдэхүүн": the same caps, a size down, indented
 * past a thin ink rule that runs down the open list's left edge (the list
 * draws it). Greyed, so the one being viewed stands out in red and bold.
 */
const SUB_ROW = cn(
  LABEL,
  'flex min-h-10 items-center py-1 text-md text-muted-foreground hover:text-ink data-[status=active]:font-semibold',
)

/**
 * A contact tile: icon over a small caption. Hairlines between and under
 * the tiles only (the grid divides them), never along the panel's edge.
 */
const TILE =
  'flex min-h-20 flex-col items-center justify-center gap-1.5 border-b border-border p-2 text-ink transition-colors hover:bg-surface-2 active:bg-surface'

/**
 * The site menu: a burger in the header that opens a panel from the left.
 * Big rows for where to go (the catalogue, which opens in place onto its
 * categories; booking; the staff's way in to admin), then the shop's two
 * ways to reach it.
 * Radix (through Sheet) gives it the focus trap, Esc, the scroll lock and
 * focus back on the burger when it closes.
 */
export function NavDrawer() {
  const [open, setOpen] = useState(false)
  const categories = useCategories(open)

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button type="button" className={BURGER} aria-label="Цэс">
          <BurgerIcon />
        </button>
      </SheetTrigger>
      <SheetContent
        side="left"
        aria-label="Цэс"
        className="w-5/6 max-w-100"
        // Focus starts on the panel itself, as the cart's does: nothing
        // inside lights up with a ring the moment it opens.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.target instanceof HTMLElement) event.target.focus()
        }}
      >
        <SheetHeader>
          <SheetTitle className="sr-only">Цэс</SheetTitle>
          <Logo className="h-4.5 w-auto text-ink" />
          <SheetClose asChild>
            <button type="button" className={CLOSE} aria-label="Хаах">
              <CloseIcon />
            </button>
          </SheetClose>
        </SheetHeader>

        <div className="flex-auto overflow-y-auto overscroll-contain">
          <MenuPhoto />
          <nav aria-label="Үндсэн цэс" className="px-(--gutter) pt-4">
            <ProductsRow categories={categories} />
            <NavRow to="/booking">Цаг захиалах</NavRow>
            {/* The barbers' way in to admin, where the reference has "Log in",
                and like it the one row with a glyph. */}
            <NavRow to="/admin/login" icon={<PersonIcon />}>
              Нэвтрэх
            </NavRow>
          </nav>

          {/* The contact tiles, flush to the panel's edges as in the
              reference. Two, because the shop has two: no empty networks. */}
          <div className="mt-8 grid grid-cols-2 divide-x divide-border border-t border-border">
            <a className={TILE} href={SHOP.instagramUrl} target="_blank" rel="noreferrer">
              <InstagramIcon />
              <span className="text-xs text-muted-foreground">Instagram</span>
            </a>
            <PhoneTile />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}

/**
 * Uppercut Deluxe's Deluxe and Matte Pomade tins on a car's dashboard,
 * served from their Shopify CDN as the shop asked, not copied here. Shopify
 * resizes on `width`; 1000px is the source's own size. Edge to edge under
 * the menu's head, cut to 4:3 from the top, where the tins are, so the rows
 * still start in the first screen of a phone. It scrolls away with them.
 * Decorative, and fetched only once the menu is first opened (the panel is
 * not in the page until then).
 */
const PHOTO = 'https://uppercutdeluxe.com/cdn/shop/files/Bundles-Gifting.jpg?v=1709266204'
const PHOTO_WIDTHS = [480, 800, 1000] as const

function MenuPhoto() {
  return (
    <img
      src={`${PHOTO}&width=800`}
      srcSet={PHOTO_WIDTHS.map((w) => `${PHOTO}&width=${w} ${w}w`).join(', ')}
      sizes="(min-width: 480px) 400px, 84vw"
      width={1000}
      height={750}
      alt=""
      className="block aspect-4/3 w-full bg-night object-cover object-top"
      decoding="async"
      referrerPolicy="no-referrer"
    />
  )
}

/** A plain row: a link that also closes the menu. */
function NavRow({ to, icon, children }: { to: '/booking' | '/admin/login'; icon?: ReactNode; children: ReactNode }) {
  return (
    <SheetClose asChild>
      <Link to={to} className={ROW} activeOptions={{ exact: true }}>
        {icon && <span className="flex w-5 flex-none justify-center">{icon}</span>}
        {children}
      </Link>
    </SheetClose>
  )
}

/**
 * The catalogue's row opens in place, as the reference's rows with children
 * do: the chevron in its ring turns over and the categories drop under it,
 * the whole catalogue first. A button, not a link: the first entry under it
 * is the link to the catalogue.
 */
function ProductsRow({ categories }: { categories: Category[] | null | 'failed' }) {
  const [expanded, setExpanded] = useState(false)
  const listId = useId()

  return (
    <div className={cn('border-b border-border', expanded && 'pb-4')}>
      <button
        type="button"
        className={cn(ROW, 'border-b-0')}
        aria-expanded={expanded}
        aria-controls={listId}
        onClick={() => setExpanded((was) => !was)}
      >
        <span className="flex-1">Бүтээгдэхүүн</span>
        <span className="flex size-11 flex-none items-center justify-center rounded-full border border-border text-ink">
          <span className="flex transition-transform duration-200 in-aria-expanded:rotate-180 motion-reduce:transition-none">
            <ChevronDown size={20} strokeWidth={2} />
          </span>
        </span>
      </button>
      <ul id={listId} hidden={!expanded} className="m-0 ml-0.5 list-none border-l border-ink py-0 pr-0 pl-7">
        <li>
          <SheetClose asChild>
            <Link to="/products" search={{}} className={SUB_ROW} activeOptions={{ exact: true, includeSearch: true }}>
              Бүх бүтээгдэхүүн
            </Link>
          </SheetClose>
        </li>
        {categories === null && <li className={cn(SUB_ROW, 'text-faint')}>Ачааллаж байна…</li>}
        {categories === 'failed' && <li className={cn(SUB_ROW, 'text-faint')}>Ангиллыг ачаалж чадсангүй</li>}
        {Array.isArray(categories) &&
          categories.map((category) => (
            <li key={category.slug}>
              <SheetClose asChild>
                <Link
                  to="/products"
                  search={{ category: category.slug }}
                  className={SUB_ROW}
                  activeOptions={{ exact: true, includeSearch: true }}
                >
                  {category.nameMn}
                </Link>
              </SheetClose>
            </li>
          ))}
      </ul>
    </div>
  )
}

/** Copies the number rather than dialling it, as everywhere on the site (phone-copy.tsx says why). */
function PhoneTile() {
  const { copied, copy, numberRef } = usePhoneCopy()
  return (
    <button type="button" className={TILE} onClick={copy}>
      <span className="flex items-center gap-1.5">
        <PhoneIcon />
        {copied ? <CopiedIcon size={16} className="text-ok" /> : <CopyIcon size={16} className="text-muted-foreground" />}
      </span>
      <span className="text-xs text-muted-foreground">
        <span ref={numberRef}>{SHOP.phone}</span>
        <span role="status" className="sr-only">
          {copied ? 'Хуулсан' : ''}
        </span>
      </span>
    </button>
  )
}

/**
 * The burger: the bare glyph in a 44px tap target, at the header's left
 * edge. Pulled left by the space around the drawn bars, so the bars, not
 * the button, line up with the page's gutter.
 */
const BURGER =
  'relative -ml-2.5 inline-flex size-11 flex-none items-center justify-center rounded-md p-0 text-ink active:bg-surface aria-expanded:bg-surface'

/** The close button: a 44px touch target, as the cart's is. */
const CLOSE = 'inline-flex size-11 items-center justify-center rounded-md p-0 active:bg-surface'

function BurgerIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

/** Sign-in: a head and shoulders, in the rows' line weight. */
function PersonIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
    </svg>
  )
}
