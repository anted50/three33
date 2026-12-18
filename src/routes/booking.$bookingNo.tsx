import { useEffect, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import {
  BookingBar,
  BookingDock,
  BookingShell,
  CENTER,
  CENTER_TITLE,
  FLOW,
  FLOW_STEPS,
  PhoneCopyBar,
  SEC,
  SKELETON,
  SectionHead,
  Steps,
  TITLE_H,
} from '~/components/booking/shell'
import { Button } from '~/components/ui/button'
import { cn } from '~/lib/utils'
import { PhoneCopy } from '~/components/phone-copy'
import { ArrowRight, CalendarIcon, CheckIcon, PinIcon } from '~/components/booking/icons'
import { CARD_HEAD, DateTile, KvRow, SummaryCard, dayOf } from '~/components/booking/summary'
import { assert } from '~/lib/assert'
import { BookingApiError, bookingApi, loadFailureHint } from '~/lib/booking/api'
import type { BookingStatus } from '~/lib/booking/api'
import { ARRIVE_LABEL, ARRIVE_NOTE, dayTitle, localDateOf, slotTime, weekdayLong } from '~/lib/booking/calendar'
import { heldBooking } from '~/lib/booking/held'
import { HOLD_MINUTES_DEFAULT } from '~/lib/booking/hold-time'
import { bookingIcs, downloadIcs } from '~/lib/booking/ics'
import { SHOP } from '~/lib/booking/shop'
import { formatCountdown } from '~/lib/countdown'
import { formatMnt } from '~/lib/money'

/**
 * One booking, opened with its private token: the QPay fee while the time is
 * held, then the confirmation. `?t=` is normally in the URL; if it isn't (a
 * link typed by hand), the copy remembered in this browser is used.
 */

const searchSchema = z.object({ t: z.string().min(10).max(100).optional().catch(undefined) })

export const Route = createFileRoute('/booking/$bookingNo')({
  ssr: false,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ t: search.t }),
  loader: async ({ params, deps }) => {
    const held = heldBooking()
    const token = deps.t ?? (held?.bookingNo === params.bookingNo ? held.token : undefined)
    if (!token) return { kind: 'gone' as const }
    try {
      return { kind: 'found' as const, token, booking: await bookingApi.status(params.bookingNo, token) }
    } catch (error) {
      // A wrong token and an unpaid hold that was swept look the same: gone.
      if (error instanceof BookingApiError && error.status === 404) return { kind: 'gone' as const }
      throw error
    }
  },
  component: BookingPage,
  pendingComponent: BookingPageLoading,
  errorComponent: BookingPageFailed,
})

/**
 * The whole hold, for the progress line: from when it was made to its
 * expiry, so it is right whatever length admin set. Falls back to the
 * default length if the server didn't say when the hold began.
 */
function holdLengthMs(booking: BookingStatus, expiresAt: number): number {
  const heldAt = booking.heldAt ? new Date(booking.heldAt).getTime() : Number.NaN
  const length = expiresAt - heldAt
  return Number.isFinite(length) && length > 0 ? length : HOLD_MINUTES_DEFAULT * 60_000
}

/**
 * Poll cadence, backing off: every 7 s for the first 35 s (the customer is
 * likely in their bank app), then every 15 s if the page was left open. The
 * customer can always check at once with "Төлбөр шалгах", and the server
 * asks QPay at most every 3 s per booking whatever this does.
 *
 * Kept this slow because every device on one connection shares the booking
 * API's 60-requests-a-minute limit (BOOKING_READ_LIMIT), and each reload of
 * this page starts the cadence over: 7 requests in a fresh page's first minute
 * (the load and 6 checks), and a reload costs one more before its first check
 * is due.
 */
const POLL_STEPS_MS = [7000, 7000, 7000, 7000, 7000]
const POLL_MAX_MS = 15000

/** The least time between two checks from the "Төлбөр шалгах" button. */
const CHECK_BUTTON_MS = 2000
const pollDelay = (attempt: number) => POLL_STEPS_MS[attempt] ?? POLL_MAX_MS

/**
 * A backstop, not the usual stop: polling ends when the hold expires. The
 * longest hold admin can choose, 30 minutes, is under 125 polls at this cadence.
 */
const POLL_ATTEMPTS_MAX = 140

function BookingPage() {
  const data = Route.useLoaderData()
  if (data.kind === 'gone') return <Expired />
  const { booking, token } = data
  if (booking.state === 'confirmed') return <Confirmed booking={booking} />
  if (booking.state === 'cancelled') return <Cancelled booking={booking} />
  return <Payment booking={booking} token={token} />
}

/** The earliest time: what a one-line caption names. A booking always has one. */
function firstOf(booking: BookingStatus) {
  const first = booking.items[0]
  assert(first, 'a booking has at least one time')
  return first
}

function Payment({ booking, token }: { booking: BookingStatus; token: string }) {
  // A hold without an expiry cannot be paid: treat it as long lapsed.
  const expiresAt = booking.expiresAt ? new Date(booking.expiresAt).getTime() : 0
  const now = useClock(expiresAt)
  const expired = now >= expiresAt
  const { check, checking, checkNow } = useFeeCheck(booking.bookingNo, token)

  useFeePolling(check, expired)

  if (expired) return <Expired onCheck={checkNow} checking={checking} />

  return (
    <BookingShell>
      <div className={FLOW} data-step="pay">
        <div className={FLOW_STEPS}>
          <Steps current={4} />
        </div>
        <div>
          <section className={SEC}>
            <SectionHead n={4} title="Төлбөр" hint="QPay" />
            <HoldTimer msLeft={expiresAt - now} totalMs={holdLengthMs(booking, expiresAt)} />
            <div className="flex items-center justify-between xl:hidden">
              <h2 className={cn(TITLE_H, 'text-3xl')}>Төлбөр төлөх</h2>
              <span className="text-xs text-muted-foreground">№ {booking.bookingNo}</span>
            </div>
            <FeeInvoice booking={booking} />
          </section>
        </div>

        <SummaryCard
          bookingNo={booking.bookingNo}
          items={booking.items.map((item) => ({ service: item.service, startsAt: item.startsAt, price: null }))}
          fee={booking.bookingFee}
          feeEach={booking.bookingFee / booking.items.length}
          dock={<Waiting />}
        >
          <BookingBar tone="light" label={checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'} onClick={checkNow} disabled={checking} />
        </SummaryCard>
      </div>
    </BookingShell>
  )
}

const PULSE_DOT = 'size-1.5 animate-blink rounded-lg bg-brand motion-reduce:animate-none'

/** Three fading red dots and what they mean: the page is watching for the payment. */
function Waiting({ className }: { className?: string }) {
  return (
    <p className={cn('flex items-center justify-center gap-2.5 text-xs text-ink-soft', className)} role="status">
      <span className="inline-flex gap-1" aria-hidden="true">
        <i className={PULSE_DOT} />
        <i className={cn(PULSE_DOT, '[animation-delay:0.2s]')} />
        <i className={cn(PULSE_DOT, '[animation-delay:0.4s]')} />
      </span>
      Төлбөр хүлээж байна, автоматаар шалгана
    </p>
  )
}

/** The current time, ticking each second until `until` has passed. */
function useClock(until: number): number {
  assert(Number.isFinite(until), 'a hold has a finite expiry')
  const [now, setNow] = useState(() => Date.now())
  const over = now >= until

  useEffect(() => {
    if (over) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [over])

  return now
}

/**
 * One fee check, for the poll and for the "Шалгах" button. A confirmed fee,
 * a released hold or a swept one (404) reloads the route, whose loader then
 * shows the right screen. Returns whether it did.
 */
function useFeeCheck(bookingNo: string, token: string) {
  const router = useRouter()
  const [checking, setChecking] = useState(false)

  async function check(): Promise<boolean> {
    try {
      const result = await bookingApi.check(bookingNo, token)
      if (result.status === 'pending') return false
    } catch (error) {
      const gone = error instanceof BookingApiError && error.status === 404
      if (!gone) {
        // Not fatal: the next check may well work.
        console.warn('Booking fee check failed', error)
        return false
      }
    }
    await router.invalidate()
    return true
  }

  /**
   * The "Төлбөр шалгах" button. It stays busy for at least CHECK_BUTTON_MS,
   * so tapping it repeatedly sends at most one check per CHECK_BUTTON_MS:
   * every tap counts against the booking API's per-IP limit.
   */
  async function checkNow() {
    if (checking) return
    setChecking(true)
    const started = Date.now()
    try {
      await check()
    } finally {
      const left = CHECK_BUTTON_MS - (Date.now() - started)
      if (left > 0) await new Promise((resolve) => setTimeout(resolve, left))
      setChecking(false)
    }
  }

  return { check, checking, checkNow }
}

/** Checks on the backing-off cadence until the hold lapses or a check settles it. */
function useFeePolling(check: () => Promise<boolean>, expired: boolean) {
  useEffect(() => {
    if (expired) return
    let cancelled = false
    let attempts = 0
    let timer: ReturnType<typeof setTimeout> | undefined

    const schedule = () => {
      if (cancelled) return
      if (attempts >= POLL_ATTEMPTS_MAX) return
      timer = setTimeout(poll, pollDelay(attempts))
    }
    const poll = async () => {
      attempts += 1
      assert(attempts <= POLL_ATTEMPTS_MAX, 'polling is bounded')
      if (await check()) return
      schedule()
    }

    schedule()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only when expiry flips
  }, [expired])
}

function HoldTimer({ msLeft, totalMs }: { msLeft: number; totalMs: number }) {
  assert(totalMs > 0, 'a hold has a positive length')
  const share = Math.max(0, Math.min(100, (msLeft / totalMs) * 100))
  return (
    // A dark band: selected text inverts to white on ink.
    <div
      className="flex items-center gap-4 bg-ink px-4 py-3 text-white selection:bg-white selection:text-ink xl:p-4.5"
      role="timer"
      aria-label="Төлөх хугацаа"
    >
      <div className="flex flex-1 flex-col gap-2">
        <span className="text-2xs tracking-caps text-faint uppercase xl:text-3xs">Цагийг тань хадгалж байна</span>
        {/* The bar is a phone's; desktop has the clock beside the QR. */}
        <span className="block h-0.5 bg-ink-soft xl:hidden">
          <i className="block h-0.5 bg-brand transition-[width] duration-1000 ease-linear" style={{ width: `${share}%` }} />
        </span>
      </div>
      <b className="text-2xl font-semibold tracking-wider tabular-nums">{formatCountdown(msLeft).padStart(5, '0')}</b>
    </div>
  )
}

/** The QR for desktop, the bank apps' deep links for a phone. */
function FeeInvoice({ booking }: { booking: BookingStatus }) {
  const invoice = booking.invoice
  return (
    // Desktop: the QR beside the banks, in one bordered card.
    <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[272px_minmax(0,1fr)] xl:items-start xl:gap-7 xl:border xl:p-6.5">
      {invoice?.qrImage && (
        <div className="flex flex-col items-center gap-0.5 border p-4.5">
          <img
            className="mb-2.5 size-49 [image-rendering:pixelated]"
            src={`data:image/png;base64,${invoice.qrImage}`}
            alt={`QPay QR ${booking.bookingNo}`}
            width={196}
            height={196}
          />
          <b className="text-3xl font-semibold">{formatMnt(booking.bookingFee)}</b>
          <small className="text-2xs text-muted-foreground xl:hidden">
            QPay · {firstOf(booking).service} · {dayOf(firstOf(booking).startsAt).slice(0, 5)} {slotTime(firstOf(booking).startsAt)}
            {booking.items.length > 1 && ` +${booking.items.length - 1}`}
          </small>
          <small className="hidden text-2xs text-muted-foreground xl:inline">№ {booking.bookingNo}</small>
        </div>
      )}
      {invoice && invoice.links.length > 0 && (
        <div>
          <p className="hidden text-sm font-semibold xl:block">QR кодыг банкны аппаараа уншуулна уу</p>
          <p className="mt-2.5 hidden text-xs text-muted-foreground xl:block">Утсаараа үзэж байгаа бол доорх банкаа сонгоод шууд төлнө.</p>
          <p className="text-2xs tracking-caps text-muted-foreground uppercase xl:hidden">Банкны аппаар төлөх</p>
          <ul className="mt-4 grid grid-cols-4 gap-2">
            {invoice.links.map((link) => (
              <li key={link.name}>
                <a
                  href={link.link}
                  className="flex h-full flex-col items-center gap-1.5 border px-1 pt-2.5 pb-2 text-center text-3xs text-ink-soft xl:px-1.5 xl:pt-3 xl:pb-2.5"
                >
                  {link.logo ? (
                    <img className="size-8 rounded-xl" src={link.logo} alt="" width={32} height={32} loading="lazy" />
                  ) : (
                    <span className="size-8 rounded-xl bg-surface" />
                  )}
                  <span>{link.description || link.name}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="hidden xl:block">
            <Waiting className="mt-5 justify-start text-2xs" />
          </div>
        </div>
      )}
    </div>
  )
}

function Confirmed({ booking }: { booking: BookingStatus }) {
  const held = heldBooking()
  const email = held?.bookingNo === booking.bookingNo ? held.email : undefined
  const addToCalendar = () => downloadIcs(`three33-${booking.bookingNo}.ics`, bookingIcs(booking))

  return (
    <BookingShell band={false}>
      {/* Desktop: the message left, the ticket right. */}
      <div className="flex flex-col gap-5.5 px-(--gutter) pt-9 pb-[calc(var(--bk-dock)+--spacing(6)+var(--safe-bottom))] xl:mx-auto xl:grid xl:max-w-page xl:grid-cols-2 xl:items-start xl:gap-16 xl:pt-16 xl:pb-30">
        <div className="flex flex-col gap-4">
          <span className="flex size-16 items-center justify-center bg-ink text-white">
            <CheckIcon size={26} />
          </span>
          <p className="hidden text-2xs tracking-caps text-brand uppercase xl:block">Захиалга № {booking.bookingNo}</p>
          <h2 className={cn(TITLE_H, 'text-6xl xl:text-7xl')}>Баталгаажлаа</h2>
          <p className="leading-normal text-ink-soft xl:max-w-115 [&_b]:font-semibold [&_b]:text-ink">
            {booking.customerName}, таныг хүлээж байна.{' '}
            {email ? (
              <>
                Баталгаажуулах и-мэйлийг <b>{email}</b> руу илгээлээ.
              </>
            ) : (
              'Баталгаажуулах и-мэйл илгээлээ.'
            )}
            <span className="hidden xl:inline">
              {' '}
              Цагаа өөрчлөх бол <PhoneCopy className="font-semibold text-ink" /> руу залгана уу.
            </span>
          </p>
          <div className="mt-3 hidden gap-3 xl:flex">
            <BookingBar className="xl:w-auto xl:px-6" icon={<CalendarIcon size={16} />} label="Календарьт нэмэх" onClick={addToCalendar} />
            <Button asChild variant="light" size="bar" className="xl:w-auto xl:px-6">
              <Link to="/products">
                <span>Дэлгүүр үзэх</span>
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-5.5">
          {/* The ticket: on desktop a black frame and header, a dashed tear line. */}
          <div className="border bg-white xl:border-ink">
            <div className={cn(CARD_HEAD, 'xl:bg-ink xl:px-6 xl:py-4 xl:border-ink xl:text-white xl:[&_b]:text-white')}>
              <span className="xl:hidden">Захиалга</span>
              <span className="hidden xl:inline">{SHOP.name}</span>
              <b>№ {booking.bookingNo}</b>
            </div>
            {/* One row per time booked, each over a dashed tear line. */}
            {booking.items.map((item) => (
              <div
                key={item.startsAt}
                className="flex items-center gap-4 border-b p-4 xl:border-dashed xl:px-6 xl:py-7"
              >
                <DateTile startsAt={item.startsAt} />
                <div className="flex flex-col gap-0.5">
                  <b className="text-lg font-semibold xl:text-3xl">{slotTime(item.startsAt)}</b>
                  <span className="text-xs text-muted-foreground">
                    {weekdayLong(localDateOf(new Date(item.startsAt)))} · {item.service}
                  </span>
                </div>
              </div>
            ))}
            <KvRow className="xl:px-5 xl:py-3" k={ARRIVE_LABEL} v={ARRIVE_NOTE} />
            <KvRow className="xl:px-5 xl:py-3" k="Урьдчилгаа" v={`${formatMnt(booking.bookingFee)} төлсөн`} tone="ok" />
            <KvRow className="xl:px-5 xl:py-3" k="Газар дээр" v="Үлдэгдлийг төлнө" />
          </div>
          <p className="flex gap-2.5 text-xs leading-normal [&_svg]:mt-px [&_svg]:shrink-0">
            <PinIcon size={16} />
            <span>
              {SHOP.district}
              <br />
              {SHOP.address}
            </span>
          </p>
        </div>
      </div>

      <div className="xl:hidden">
        <BookingDock>
          <BookingBar icon={<CalendarIcon size={16} />} label="Календарьт нэмэх" onClick={addToCalendar} />
          <p className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Өөрчлөх бол залгана уу</span>
            <PhoneCopy className="font-semibold text-ink" />
          </p>
        </BookingDock>
      </div>
    </BookingShell>
  )
}

/**
 * The hold lapsed, or the link points at nothing. An unpaid hold is deleted,
 * so "never paid" and "expired" are one screen. A payment that lands at the
 * last second is still caught: "Төлбөр шалгах" asks QPay once more.
 */
function Expired({ onCheck, checking }: { onCheck?: () => void; checking?: boolean }) {
  return (
    <BookingShell band={false}>
      <div className={CENTER}>
        <div className="text-8xl font-semibold text-line-strong tabular-nums">00:00</div>
        <h2 className={CENTER_TITLE}>Хугацаа дууслаа</h2>
        <p className="text-muted-foreground">Хугацаандаа төлбөр орж ирээгүй тул цагийг чөлөөллөө. Танаас мөнгө хасагдаагүй.</p>
        {onCheck && <p className="text-2xs text-muted-foreground">Төлсөн бол хэдэн секунд хүлээгээд дахин шалгана уу.</p>}
      </div>
      <BookingDock>
        <Button asChild size="bar">
          <Link to="/booking">
            <span>Дахин захиалах</span>
            <ArrowRight />
          </Link>
        </Button>
        {onCheck && <BookingBar tone="light" label={checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'} onClick={onCheck} disabled={checking} />}
      </BookingDock>
    </BookingShell>
  )
}

function Cancelled({ booking }: { booking: BookingStatus }) {
  return (
    <BookingShell band={false}>
      <div className={CENTER}>
        <h2 className={CENTER_TITLE}>Захиалга цуцлагдсан</h2>
        <p className="text-muted-foreground">
          {booking.items.map((item) => `${dayTitle(localDateOf(new Date(item.startsAt)))} ${slotTime(item.startsAt)}`).join(', ')}-ын захиалга
          цуцлагдсан байна. Асуух зүйл
          байвал залгана уу.
        </p>
      </div>
      <BookingDock>
        <PhoneCopyBar />
        <Button asChild variant="light" size="bar">
          <Link to="/booking">
            <span>Шинэ цаг захиалах</span>
          </Link>
        </Button>
      </BookingDock>
    </BookingShell>
  )
}

function BookingPageLoading() {
  return (
    <BookingShell band={false}>
      <div className={FLOW}>
        <div>
          <div className={SKELETON} aria-busy="true" aria-label="Ачаалж байна" />
        </div>
      </div>
    </BookingShell>
  )
}

function BookingPageFailed({ error }: { error: unknown }) {
  const router = useRouter()
  return (
    <BookingShell band={false}>
      <div className={CENTER}>
        <h2 className={CENTER_TITLE}>Ачаалж чадсангүй</h2>
        <p className="text-muted-foreground">{loadFailureHint(error)}</p>
      </div>
      <BookingDock>
        <BookingBar label="Дахин оролдох" onClick={() => void router.invalidate()} />
      </BookingDock>
    </BookingShell>
  )
}
