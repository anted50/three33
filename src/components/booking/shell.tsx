import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Footer, Header } from '~/components/layout'
import { SHOP } from '~/lib/booking/shop'
import { longDay, slotTime, todayUb } from '~/lib/booking/calendar'
import { CopiedIcon, CopyIcon, usePhoneCopy } from '~/components/phone-copy'
import { Button } from '~/components/ui/button'
import { cn } from '~/lib/utils'
import { ArrowRight, ChevronLeft } from './icons'

/** The "·" between the band's facts. */
const META_DOT = "before:mr-3.5 before:content-['·']"

/** A hairline between the city strip's three parts. */
const CITY_RULE = 'before:relative before:top-px before:mx-2.5 before:inline-block before:h-2.75 before:w-px before:bg-border'

/**
 * The booking pages' frame, after the V1 designs in Figma ("Three33 —
 * Booking"): the storefront's mono face throughout, a step bar, uppercase
 * titles and full-width black buttons.
 *
 * Desktop keeps the storefront around the flow — site header, the barber
 * photo band, the footer. A phone gets the header and the city strip under
 * it; the rest is hidden.
 */
export function BookingShell({ children, band = true }: { children: ReactNode; band?: boolean }) {
  return (
    // --bk-dock is the phone dock's height, so the page can scroll clear of it.
    // The site header stays on a phone too: its logo and products icon are the
    // only way back to the shop from here. The footer and the photo band are
    // desktop-only. On desktop the header is let go of its sticky so the band,
    // not the header, owns the top.
    <div className="[--bk-dock:150px] max-xl:[&>footer]:hidden xl:[&>header]:relative">
      <Header />
      <CityStrip />
      {band && (
        // A dark band: selected text inverts to white on ink.
        <section className="relative hidden h-50 overflow-hidden bg-ink text-white selection:bg-white selection:text-ink xl:block">
          <img src="/hero-road-to-barber-1200.webp" alt="" className="absolute inset-0 size-full object-cover opacity-45" />
          <div className="relative mx-auto max-w-page px-(--gutter) pt-13">
            <p className="mb-3 text-2xs tracking-caps-wide text-red-400 uppercase">Онлайн цаг захиалга</p>
            <h1 className="text-7xl leading-none font-semibold tracking-tight uppercase">Цаг захиалах</h1>
            <p className="mt-4 flex gap-3.5 text-xs text-line-strong">
              <span>Нэг сандал · нэг барбер</span>
              <span className={META_DOT}>{SHOP.address}</span>
              <span className={META_DOT}>{SHOP.phone}</span>
            </p>
          </div>
        </section>
      )}
      <main className="text-sm leading-cozy text-ink">{children}</main>
      <Footer />
    </div>
  )
}

/** "УЛААНБААТАР | 2026.10.24 БЯМБА | 18:03" under the phone header: every time on these pages is UB time. */
function CityStrip() {
  const now = useMinuteClock()
  return (
    <div
      className="flex h-7.5 items-center justify-center border-b text-2xs tracking-wider text-muted-foreground uppercase xl:hidden"
      aria-hidden="true"
    >
      <span>Улаанбаатар</span>
      <span className={CITY_RULE}>{longDay(todayUb(now))}</span>
      <span className={CITY_RULE}>{slotTime(now)}</span>
    </div>
  )
}

/** The current time, re-rendered on each new minute. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    // Wait for the next minute boundary, then tick once a minute.
    let interval: ReturnType<typeof setInterval> | undefined
    const timeout = setTimeout(() => {
      setNow(new Date())
      interval = setInterval(() => setNow(new Date()), 60_000)
    }, 60_000 - (Date.now() % 60_000))
    return () => {
      clearTimeout(timeout)
      clearInterval(interval)
    }
  }, [])
  return now
}

const STEP_LABELS = ['Үйлчилгээ', 'Цаг', 'Мэдээлэл', 'Төлбөр'] as const

/**
 * "01 ҮЙЛЧИЛГЭЭ  02 ЦАГ  03 МЭДЭЭЛЭЛ  04 ТӨЛБӨР": a line per step, dark up to
 * the current one. A phone shows the first three; payment is its own screen.
 */
export function Steps({ current }: { current: 1 | 2 | 3 | 4 }) {
  return (
    <ol className="flex gap-1.5 xl:gap-2" aria-label="Алхам">
      {STEP_LABELS.map((label, i) => {
        const n = i + 1
        return (
          <li
            key={label}
            className={cn(
              'min-w-0 flex-1 truncate border-t-2 pt-2 text-3xs tracking-caps whitespace-nowrap text-muted-foreground uppercase xl:pt-2.5 xl:text-2xs',
              'data-[done=true]:border-t-ink aria-[current=step]:font-semibold aria-[current=step]:text-ink',
              // A phone shows three steps; payment is its own screen.
              n === STEP_LABELS.length && 'max-xl:hidden',
            )}
            data-done={n <= current}
            aria-current={n === current ? 'step' : undefined}
          >
            {String(n).padStart(2, '0')} {label}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * The flow's page: on a phone one step per screen, padded clear of the fixed
 * dock; from `xl` the storefront's column with the summary on the right.
 * `group/flow` lets a step's `data-step` steer the sections inside it.
 */
export const FLOW =
  'group/flow min-h-[calc(100dvh-var(--header-bar)-31px)] px-(--gutter) pt-6 pb-[calc(var(--bk-dock)+--spacing(6)+var(--safe-bottom))] xl:mx-auto xl:grid xl:min-h-0 xl:max-w-page xl:grid-cols-[minmax(0,1fr)_316px] xl:items-start xl:gap-9 xl:pt-9 xl:pb-24'

/** The step bar's cell: full width on desktop, and gone on a phone's payment screen. */
export const FLOW_STEPS = 'xl:col-span-full group-data-[step=pay]/flow:max-xl:hidden'

/** A step's section; payment has no step bar on a phone, so the timer leads. */
export const SEC = 'flex flex-col gap-4.5 pt-5 group-data-[step=pay]/flow:pt-0 xl:gap-4 xl:pt-0'

/** A message in the middle of the screen: payment lapsed, booking off, a load that failed. */
export const CENTER =
  'flex min-h-[calc(100dvh-var(--header-bar)-31px-var(--bk-dock))] flex-col items-center justify-center gap-3.5 px-9 py-10 text-center leading-normal xl:mx-auto xl:min-h-0 xl:max-w-130 xl:px-(--gutter) xl:pt-24 xl:pb-8'
export const CENTER_TITLE = 'text-2xl leading-tight font-semibold uppercase xl:text-4xl'

/** The grey block that shimmers while a page loads. */
export const SKELETON =
  'mt-5 h-90 animate-shimmer bg-linear-to-r from-surface via-line-soft to-surface bg-size-[200%_100%] motion-reduce:animate-none'

/** The big uppercase page title. */
export const TITLE_H = 'text-5xl leading-tighter font-semibold tracking-tight uppercase'

/** The big uppercase title, with "‹ Back" above it when there is a step to go back to. */
export function BookingTitle({
  children,
  onBack,
  backLabel,
  sub,
  className,
}: {
  children: ReactNode
  onBack?: () => void
  backLabel?: string
  sub?: ReactNode
  className?: string
}) {
  return (
    <header className={cn('flex flex-col gap-2.5', className)}>
      {onBack && (
        <button type="button" className="-ml-1 inline-flex items-center gap-2 self-start px-1 py-0.5 text-xs text-ink-soft" onClick={onBack}>
          <ChevronLeft size={20} />
          {backLabel ?? 'Буцах'}
        </button>
      )}
      <h2 className={TITLE_H}>{children}</h2>
      {sub && <p className="text-sm text-ink-soft">{sub}</p>}
    </header>
  )
}

/** Desktop's numbered section heading: "1. ҮЙЛЧИЛГЭЭ ........ hint". */
export function SectionHead({ n, title, hint }: { n: number; title: string; hint?: ReactNode }) {
  return (
    <div className="hidden items-baseline justify-between gap-4 xl:flex">
      <h3 className="text-xs font-semibold tracking-caps uppercase">
        {n}. {title}
      </h3>
      {hint && <span className="text-2xs text-muted-foreground">{hint}</span>}
    </div>
  )
}

/** The bar's tones: black, red for paying, white for the secondary action. */
const BAR_VARIANT = { dark: 'default', red: 'brand', light: 'light' } as const

/**
 * The full-width button: uppercase, centred, an arrow after the label when
 * it moves the customer on. Black, red for paying, outlined for the
 * secondary action. `flex`, not the Button's inline-flex: an inline box in a
 * block parent leaves a line-height gap under it.
 */
export function BookingBar({
  label,
  icon,
  arrow = false,
  onClick,
  disabled,
  tone = 'dark',
  type = 'button',
  form,
  className,
}: {
  label: ReactNode
  icon?: ReactNode
  arrow?: boolean
  onClick?: () => void
  disabled?: boolean
  tone?: 'dark' | 'red' | 'light'
  type?: 'button' | 'submit'
  form?: string
  className?: string
}) {
  return (
    <Button
      type={type}
      form={form}
      variant={BAR_VARIANT[tone]}
      size="bar"
      className={cn('flex rounded-none', className)}
      onClick={onClick}
      disabled={disabled}
    >
      {icon}
      <span>{label}</span>
      {arrow && <ArrowRight />}
    </Button>
  )
}

/**
 * The bar that used to dial the shop. It copies the number instead (see
 * components/phone-copy.tsx for why), and says so for a moment once it has.
 */
export function PhoneCopyBar() {
  const { copied, copy, numberRef } = usePhoneCopy()
  return (
    // The copy icons take the bar's colour; the tick, once copied, goes green.
    <Button
      type="button"
      size="bar"
      className="flex rounded-none"
      onClick={copy}
    >
      {copied ? <CopiedIcon size={16} className="text-green-400" /> : <CopyIcon size={16} className="text-current" />}
      <span role="status">
        {copied ? (
          'Хуулсан'
        ) : (
          <>
            <span ref={numberRef}>{SHOP.phone}</span> дугаар хуулах
          </>
        )}
      </span>
    </Button>
  )
}

/**
 * What sits at the bottom of a phone screen: a white panel over a top
 * border, fixed, holding a line of context and the button. On desktop it is
 * just a block in the flow.
 */
export function BookingDock({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'fixed inset-x-0 bottom-0 z-10 flex flex-col gap-3 border-t bg-white px-(--gutter) pt-3.5 pb-[calc(--spacing(5)+var(--safe-bottom))]',
        'xl:static xl:mx-auto xl:mb-24 xl:w-full xl:max-w-130 xl:border-0 xl:p-0',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** The `xl` breakpoint (app.css @theme), so JS and CSS agree on which layout is up. */
export const DESKTOP_QUERY = '(min-width: 1000px)'

export function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches)
  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY)
    const update = () => setDesktop(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  return desktop
}
