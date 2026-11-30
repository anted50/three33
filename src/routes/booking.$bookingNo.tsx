import { useEffect, useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { BookingBar, BookingDock, BookingShell, PhoneCopyBar, SectionHead, Steps } from '~/components/booking/shell'
import { PhoneCopy } from '~/components/phone-copy'
import { ArrowRight, CalendarIcon, CheckIcon, PinIcon } from '~/components/booking/icons'
import { DateTile, KvRow, SummaryCard, dayOf, timeRange } from '~/components/booking/summary'
import { assert } from '~/lib/assert'
import { BookingApiError, bookingApi, loadFailureHint } from '~/lib/booking/api'
import type { BookingStatus } from '~/lib/booking/api'
import { dayTitle, formatDuration, localDateOf, slotTime, weekdayLong } from '~/lib/booking/calendar'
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
      <div className="bk-flow" data-step="pay">
        <div className="bk-flow__steps">
          <Steps current={4} />
        </div>
        <div className="bk-flow__main">
          <section className="bk-sec">
            <SectionHead n={4} title="Төлбөр" hint="QPay" />
            <HoldTimer msLeft={expiresAt - now} totalMs={holdLengthMs(booking, expiresAt)} />
            <div className="bk-titlerow bk-only-mobile">
              <h2 className="bk-title__h">Төлбөр төлөх</h2>
              <span>№ {booking.bookingNo}</span>
            </div>
            <FeeInvoice booking={booking} />
          </section>
        </div>

        <SummaryCard
          bookingNo={booking.bookingNo}
          service={booking.service}
          durationMinutes={minutesOf(booking)}
          startsAt={booking.startsAt}
          endsAt={booking.endsAt}
          price={null}
          fee={booking.bookingFee}
          dock={<Waiting />}
        >
          <BookingBar tone="light" label={checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'} onClick={checkNow} disabled={checking} />
        </SummaryCard>
      </div>
    </BookingShell>
  )
}

function minutesOf(booking: BookingStatus): number {
  return Math.round((new Date(booking.endsAt).getTime() - new Date(booking.startsAt).getTime()) / 60_000)
}

/** Three fading red dots and what they mean: the page is watching for the payment. */
function Waiting() {
  return (
    <p className="bk-waiting" role="status">
      <span className="bk-waiting__dots" aria-hidden="true">
        <i />
        <i />
        <i />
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
    <div className="bk-timer" role="timer" aria-label="Төлөх хугацаа">
      <div className="bk-timer__left">
        <span className="bk-timer__label">Цагийг тань хадгалж байна</span>
        <span className="bk-timer__track">
          <i style={{ width: `${share}%` }} />
        </span>
      </div>
      <b className="bk-timer__clock">{formatCountdown(msLeft).padStart(5, '0')}</b>
    </div>
  )
}

/** The QR for desktop, the bank apps' deep links for a phone. */
function FeeInvoice({ booking }: { booking: BookingStatus }) {
  const invoice = booking.invoice
  return (
    <div className="bk-pay">
      {invoice?.qrImage && (
        <div className="bk-qr">
          <img src={`data:image/png;base64,${invoice.qrImage}`} alt={`QPay QR ${booking.bookingNo}`} width={196} height={196} />
          <b className="bk-qr__amount">{formatMnt(booking.bookingFee)}</b>
          <small className="bk-only-mobile">
            QPay · {booking.service} · {dayOf(booking.startsAt).slice(0, 5)} {slotTime(booking.startsAt)}
          </small>
          <small className="bk-only-desktop">№ {booking.bookingNo}</small>
        </div>
      )}
      {invoice && invoice.links.length > 0 && (
        <div className="bk-banks">
          <p className="bk-banks__lead bk-only-desktop">QR кодыг банкны аппаараа уншуулна уу</p>
          <p className="bk-banks__sub bk-only-desktop">Утсаараа үзэж байгаа бол доорх банкаа сонгоод шууд төлнө.</p>
          <p className="bk-label bk-only-mobile">Банкны аппаар төлөх</p>
          <ul className="bk-banks__list">
            {invoice.links.map((link) => (
              <li key={link.name}>
                <a href={link.link} className="bk-bank">
                  {link.logo ? <img src={link.logo} alt="" width={32} height={32} loading="lazy" /> : <span className="bk-bank__dot" />}
                  <span>{link.description || link.name}</span>
                </a>
              </li>
            ))}
          </ul>
          <div className="bk-only-desktop">
            <Waiting />
          </div>
        </div>
      )}
    </div>
  )
}

function Confirmed({ booking }: { booking: BookingStatus }) {
  const held = heldBooking()
  const email = held?.bookingNo === booking.bookingNo ? held.email : undefined
  const minutes = minutesOf(booking)
  const date = localDateOf(new Date(booking.startsAt))
  const addToCalendar = () => downloadIcs(`three33-${booking.bookingNo}.ics`, bookingIcs(booking))

  return (
    <BookingShell band={false}>
      <div className="bk-done">
        <div className="bk-done__head">
          <span className="bk-okbox">
            <CheckIcon size={26} />
          </span>
          <p className="bk-eyebrow bk-only-desktop">Захиалга № {booking.bookingNo}</p>
          <h2 className="bk-title__h bk-done__title">Баталгаажлаа</h2>
          <p className="bk-done__text">
            {booking.customerName}, таныг хүлээж байна.{' '}
            {email ? (
              <>
                Баталгаажуулах и-мэйлийг <b>{email}</b> руу илгээлээ.
              </>
            ) : (
              'Баталгаажуулах и-мэйл илгээлээ.'
            )}
            <span className="bk-only-desktop">
              {' '}
              Цагаа өөрчлөх бол <PhoneCopy /> руу залгана уу.
            </span>
          </p>
          <div className="bk-done__actions bk-only-desktop">
            <BookingBar icon={<CalendarIcon size={16} />} label="Календарьт нэмэх" onClick={addToCalendar} />
            <Link to="/products" className="bk-bar" data-tone="light">
              <span>Дэлгүүр үзэх</span>
            </Link>
          </div>
        </div>

        <div className="bk-done__side">
          <div className="bk-card bk-ticket">
            <div className="bk-card__head">
              <span className="bk-only-mobile">Захиалга</span>
              <span className="bk-only-desktop">{SHOP.name}</span>
              <b>№ {booking.bookingNo}</b>
            </div>
            <div className="bk-ticket__when">
              <DateTile startsAt={booking.startsAt} />
              <div>
                <b>{timeRange(booking.startsAt, booking.endsAt)}</b>
                <span>
                  {weekdayLong(date)} · {booking.service} · {formatDuration(minutes)}
                </span>
              </div>
            </div>
            <KvRow k="Урьдчилгаа" v={`${formatMnt(booking.bookingFee)} төлсөн`} tone="ok" />
            <KvRow k="Газар дээр" v="Үлдэгдлийг төлнө" />
          </div>
          <p className="bk-address">
            <PinIcon size={16} />
            <span>
              {SHOP.district}
              <br />
              {SHOP.address}
            </span>
          </p>
        </div>
      </div>

      <div className="bk-only-mobile">
        <BookingDock>
          <BookingBar icon={<CalendarIcon size={16} />} label="Календарьт нэмэх" onClick={addToCalendar} />
          <p className="bk-dock__foot">
            <span>Өөрчлөх бол залгана уу</span>
            <PhoneCopy />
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
      <div className="bk-center">
        <div className="bk-center__clock">00:00</div>
        <h2 className="bk-center__title">Хугацаа дууслаа</h2>
        <p className="bk-muted">Хугацаандаа төлбөр орж ирээгүй тул цагийг чөлөөллөө. Танаас мөнгө хасагдаагүй.</p>
        {onCheck && <p className="bk-center__fine">Төлсөн бол хэдэн секунд хүлээгээд дахин шалгана уу.</p>}
      </div>
      <BookingDock>
        <Link to="/booking" className="bk-bar" data-tone="dark">
          <span>Дахин захиалах</span>
          <ArrowRight />
        </Link>
        {onCheck && <BookingBar tone="light" label={checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'} onClick={onCheck} disabled={checking} />}
      </BookingDock>
    </BookingShell>
  )
}

function Cancelled({ booking }: { booking: BookingStatus }) {
  return (
    <BookingShell band={false}>
      <div className="bk-center">
        <h2 className="bk-center__title">Захиалга цуцлагдсан</h2>
        <p className="bk-muted">
          {dayTitle(localDateOf(new Date(booking.startsAt)))} {slotTime(booking.startsAt)}-ын захиалга цуцлагдсан байна. Асуух зүйл
          байвал залгана уу.
        </p>
      </div>
      <BookingDock>
        <PhoneCopyBar />
        <Link to="/booking" className="bk-bar" data-tone="light">
          <span>Шинэ цаг захиалах</span>
        </Link>
      </BookingDock>
    </BookingShell>
  )
}

function BookingPageLoading() {
  return (
    <BookingShell band={false}>
      <div className="bk-flow">
        <div className="bk-flow__main">
          <div className="bk-skeleton" aria-busy="true" aria-label="Ачаалж байна" />
        </div>
      </div>
    </BookingShell>
  )
}

function BookingPageFailed({ error }: { error: unknown }) {
  const router = useRouter()
  return (
    <BookingShell band={false}>
      <div className="bk-center">
        <h2 className="bk-center__title">Ачаалж чадсангүй</h2>
        <p className="bk-muted">{loadFailureHint(error)}</p>
      </div>
      <BookingDock>
        <BookingBar label="Дахин оролдох" onClick={() => void router.invalidate()} />
      </BookingDock>
    </BookingShell>
  )
}
