import type { ReactNode } from 'react'
import { createFileRoute, Link } from '@tanstack/react-router'
import { ArrowRight, PhoneIcon, ScissorsIcon } from '~/components/booking/icons'
import { ProductsIcon } from '~/components/layout'
import { Logo } from '~/components/logo'
import { CopiedIcon, CopyIcon, usePhoneCopy } from '~/components/phone-copy'
import { Button } from '~/components/ui/button'
import { SHOP } from '~/lib/booking/shop'

/**
 * The site's root and its only home page: where the Instagram profile and the
 * header logo both lead. It asks one question, what did you come for, and
 * sends the visitor straight there. (/shop, the old storefront home, now
 * redirects here: see src/lib/server/retired-paths.ts.)
 *
 * No site header or footer: search, the cart and the address are a second set
 * of choices beside the four this page exists to offer.
 */
export const Route = createFileRoute('/')({
  component: LinkHome,
})

function LinkHome() {
  return (
    <main data-link-home className="flex min-h-dvh flex-col bg-ink text-white selection:bg-white selection:text-ink split:grid split:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="relative split:flex split:flex-col split:justify-end split:overflow-hidden">
        <BoardPhoto />
        {/* Stacked, the name is pulled up over the photo's faded foot. In two
            columns it sits at the bottom of the photo's column, on a fade of
            its own: on a short screen the photo is still bright down there. */}
        <header className="relative mx-auto -mt-16 w-full max-w-130 px-(--gutter) split:mx-0 split:mt-0 split:max-w-none split:bg-linear-to-t split:from-ink split:from-40% split:to-transparent split:px-8 split:pt-24 split:pb-8 split:lg:px-12 split:lg:pb-12">
          <Logo className="mb-4 h-4.5 w-auto split:h-6" />
          <h1 className="text-5xl leading-tighter tracking-tighter split:text-7xl split:lg:text-8xl split:2xl:text-9xl">
            Three33 <span className="text-white/62">Barber</span>
          </h1>
          <p className="mt-2 text-xs tracking-caps text-brand-light uppercase split:mt-4">Улаанбаатар</p>
        </header>
      </div>
      <Links />
    </main>
  )
}

/**
 * The shop's "ROAD TO BARBER" board, kept at its own 4:3 at every width so the
 * lettering is never cropped: here it is the headline, not a backdrop darkened
 * to set copy on.
 *
 * The edges fade into the page's ink, the foot always and the right side once
 * the links sit beside it, so the photo has no visible frame.
 */
const BOARD_FADE =
  'after:absolute after:inset-0 after:bg-linear-to-b after:from-night/10 after:via-transparent after:via-45% after:to-ink ' +
  'split:before:absolute split:before:inset-0 split:before:z-10 split:before:bg-linear-to-r split:before:from-transparent split:before:from-80% split:before:to-ink'

/** Decorative: the name under it says what the picture does. The page's LCP, so fetched first. */
function BoardPhoto() {
  return (
    <div className={`relative aspect-4/3 w-full overflow-hidden split:absolute split:inset-x-0 split:top-0 ${BOARD_FADE}`} aria-hidden="true">
      <img
        src="/hero-road-to-barber-1200.webp"
        srcSet="/hero-road-to-barber-760.webp 760w, /hero-road-to-barber-1200.webp 1200w, /hero-road-to-barber-1920.webp 1920w"
        sizes="(min-width: 900px) 60vw, (min-width: 640px) and (orientation: landscape) 60vw, 100vw"
        width={1200}
        height={900}
        alt=""
        className="block size-full object-cover brightness-125 contrast-106"
        decoding="async"
        fetchPriority="high"
      />
    </div>
  )
}

/**
 * Every row alike, a white frame on the band's dark: booking leads by being
 * first, as it is what most visitors come for.
 */
function Links() {
  return (
    <nav
      aria-label="Холбоосууд"
      className="mx-auto flex w-full max-w-130 flex-col gap-2.5 px-(--gutter) pt-6 pb-[calc(--spacing(6)+var(--safe-bottom))] split:max-w-150 split:justify-center split:pr-8 split:pl-0 split:lg:px-12"
    >
      <Button asChild variant="dark" size="tile">
        <Link to="/booking">
          <TileContent icon={<ScissorsIcon size={20} strokeWidth={1.8} />} label="Цаг захиалах" end={<ArrowRight />} />
        </Link>
      </Button>
      <Button asChild variant="dark" size="tile">
        <Link to="/products">
          <TileContent icon={<ProductsIcon />} label="Үсний бүтээгдэхүүн" end={<ArrowRight />} />
        </Link>
      </Button>
      <Button asChild variant="dark" size="tile">
        {/* noreferrer, as in the footer: no reason to hand Instagram the page. */}
        <a href={SHOP.instagramUrl} target="_blank" rel="noreferrer">
          <TileContent icon={<InstagramIcon />} label="Instagram" detail={SHOP.instagramHandle} end={<ArrowOutIcon />} />
        </a>
      </Button>
      <PhoneTile />
    </nav>
  )
}

/** Copies the number rather than dialling it, as everywhere on the site (phone-copy.tsx says why). */
function PhoneTile() {
  const { copied, copy, numberRef } = usePhoneCopy()
  return (
    <Button type="button" variant="dark" size="tile" onClick={copy}>
      <TileContent
        icon={<PhoneIcon />}
        label={<span ref={numberRef}>{SHOP.phone}</span>}
        detail={<span role="status">{copied ? 'Хуулсан' : 'Дугаар хуулах'}</span>}
        end={copied ? <CopiedIcon size={18} className="text-ok-on-dark" /> : <CopyIcon size={18} className="text-current" />}
      />
    </Button>
  )
}

/** A row's inside: the icon in a fixed column so the labels line up, then the label, then the end glyph. */
function TileContent({ icon, label, detail, end }: { icon: ReactNode; label: ReactNode; detail?: ReactNode; end: ReactNode }) {
  return (
    <>
      <span className="flex w-5 flex-none justify-center">{icon}</span>
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block">{label}</span>
        {detail && <span className="block truncate text-xs font-normal tracking-normal text-faint">{detail}</span>}
      </span>
      <span className="flex-none opacity-70">{end}</span>
    </>
  )
}

/** Drawn here because lucide no longer ships brand marks. */
function InstagramIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="16.8" cy="7.2" r="0.6" fill="currentColor" />
    </svg>
  )
}

/** Up and out, against the other rows' straight arrow: this one leaves the site. */
function ArrowOutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
      <path d="M7 17L17 7M8 7h9v9" />
    </svg>
  )
}
