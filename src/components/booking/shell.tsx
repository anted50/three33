import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Footer, Header } from '~/components/layout'
import { SHOP } from '~/lib/booking/shop'
import { longDay, slotTime, todayUb } from '~/lib/booking/calendar'
import { CopiedIcon, CopyIcon, usePhoneCopy } from '~/components/phone-copy'
import { ArrowRight, ChevronLeft } from './icons'

/**
 * The booking pages' frame, after the V1 designs in Figma ("Three33 —
 * Booking"): the storefront's mono face throughout, a step bar, uppercase
 * titles and full-width black buttons.
 *
 * Desktop keeps the storefront around the flow — site header, the barber
 * photo band, the footer. A phone gets the header and the city strip under
 * it; the rest is hidden (booking.css).
 */
export function BookingShell({ children, band = true }: { children: ReactNode; band?: boolean }) {
  return (
    <div className="bk">
      <Header />
      <CityStrip />
      {band && (
        <section className="bk-band">
          <img src="/hero-road-to-barber-1200.webp" alt="" className="bk-band__photo" />
          <div className="bk-band__in">
            <p className="bk-band__eyebrow">Онлайн цаг захиалга</p>
            <h1 className="bk-band__title">Цаг захиалах</h1>
            <p className="bk-band__meta">
              <span>Нэг сандал · нэг барбер</span>
              <span>{SHOP.address}</span>
              <span>{SHOP.phone}</span>
            </p>
          </div>
        </section>
      )}
      <main className="bk-main">{children}</main>
      <Footer />
    </div>
  )
}

/** "УЛААНБААТАР | 2026.10.24 БЯМБА | 18:03" under the phone header: every time on these pages is UB time. */
function CityStrip() {
  const now = useMinuteClock()
  return (
    <div className="bk-city" aria-hidden="true">
      <span>Улаанбаатар</span>
      <span>{longDay(todayUb(now))}</span>
      <span>{slotTime(now)}</span>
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
    <ol className="bk-steps" aria-label="Алхам">
      {STEP_LABELS.map((label, i) => {
        const n = i + 1
        return (
          <li
            key={label}
            className="bk-steps__item"
            data-done={n <= current}
            aria-current={n === current ? 'step' : undefined}
            data-last={n === STEP_LABELS.length}
          >
            {String(n).padStart(2, '0')} {label}
          </li>
        )
      })}
    </ol>
  )
}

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
    <header className={`bk-title ${className ?? ''}`}>
      {onBack && (
        <button type="button" className="bk-back" onClick={onBack}>
          <ChevronLeft size={20} />
          {backLabel ?? 'Буцах'}
        </button>
      )}
      <h2 className="bk-title__h">{children}</h2>
      {sub && <p className="bk-title__sub">{sub}</p>}
    </header>
  )
}

/** Desktop's numbered section heading: "1. ҮЙЛЧИЛГЭЭ ........ hint". */
export function SectionHead({ n, title, hint }: { n: number; title: string; hint?: ReactNode }) {
  return (
    <div className="bk-sechead">
      <h3>
        {n}. {title}
      </h3>
      {hint && <span>{hint}</span>}
    </div>
  )
}

/**
 * The full-width button: uppercase, centred, an arrow after the label when
 * it moves the customer on. Black, red for paying, outlined for the
 * secondary action.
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
}: {
  label: ReactNode
  icon?: ReactNode
  arrow?: boolean
  onClick?: () => void
  disabled?: boolean
  tone?: 'dark' | 'red' | 'light'
  type?: 'button' | 'submit'
  form?: string
}) {
  return (
    <button type={type} form={form} className="bk-bar" data-tone={tone} onClick={onClick} disabled={disabled}>
      {icon}
      <span>{label}</span>
      {arrow && <ArrowRight />}
    </button>
  )
}

/**
 * The bar that used to dial the shop. It copies the number instead (see
 * components/phone-copy.tsx for why), and says so for a moment once it has.
 */
export function PhoneCopyBar() {
  const { copied, copy, numberRef } = usePhoneCopy()
  return (
    <button type="button" className="bk-bar" data-tone="dark" onClick={copy}>
      {copied ? <CopiedIcon size={16} /> : <CopyIcon size={16} />}
      <span role="status">
        {copied ? (
          'Хуулсан'
        ) : (
          <>
            <span ref={numberRef}>{SHOP.phone}</span> дугаар хуулах
          </>
        )}
      </span>
    </button>
  )
}

/**
 * What sits at the bottom of a phone screen: a white panel over a top
 * border, fixed, holding a line of context and the button. On desktop it is
 * just a block in the flow.
 */
export function BookingDock({ children }: { children: ReactNode }) {
  return <div className="bk-dock">{children}</div>
}

/** Matches booking.css's breakpoint, so JS and CSS agree on which layout is up. */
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
