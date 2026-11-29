import type { ReactNode } from 'react'
import { dayOfMonth, formatDuration, localDateOf, monthLabel, shortDay, slotTime } from '~/lib/booking/calendar'
import { formatMnt } from '~/lib/money'

/** The date tile: a black "10-р сар" band over a big "27", in a black frame. */
export function DateTile({ startsAt }: { startsAt: string }) {
  const date = localDateOf(new Date(startsAt))
  return (
    <span className="bk-date">
      <small>{monthLabel(date)}</small>
      <b>{dayOfMonth(date)}</b>
    </span>
  )
}

/** "14:30 — 15:15" */
export function timeRange(startsAt: string, endsAt: string): string {
  return `${slotTime(startsAt)} — ${slotTime(endsAt)}`
}

/** "10.27 Мягмар" for an instant. */
export function dayOf(instant: string): string {
  return shortDay(localDateOf(new Date(instant)))
}

/** A label-left, value-right row; consecutive rows are split by a dashed line. */
export function KvRow({ k, v, tone }: { k: ReactNode; v: ReactNode; tone?: 'ok' }) {
  return (
    <div className="bk-kv">
      <span>{k}</span>
      <b data-tone={tone}>{v}</b>
    </div>
  )
}

interface Order {
  service: string | null
  durationMinutes: number | null
  startsAt: string | null
  endsAt: string | null
  price: number | null
}

/** Үйлчилгээ, Огноо, Цаг and, when known, what is paid at the shop. */
function OrderRows({ service, durationMinutes, startsAt, endsAt, price }: Order) {
  const what = service && durationMinutes ? `${service} · ${formatDuration(durationMinutes)}` : (service ?? '—')
  return (
    <>
      <KvRow k="Үйлчилгээ" v={what} />
      <KvRow k="Огноо" v={startsAt ? dayOf(startsAt) : '—'} />
      <KvRow k="Цаг" v={startsAt && endsAt ? timeRange(startsAt, endsAt) : '—'} />
      {price !== null && <KvRow k="Газар дээр" v={formatMnt(price)} />}
    </>
  )
}

/** The "ТАНЫ ЗАХИАЛГА" card: what is booked, row by row. */
export function OrderCard({ action, ...order }: Order & { action?: ReactNode }) {
  return (
    <div className="bk-card">
      <div className="bk-card__head">
        <span>Таны захиалга</span>
        {action}
      </div>
      <OrderRows {...order} />
    </div>
  )
}

/**
 * The right-hand column. On desktop: the order, what's paid now, the button
 * and a note. On a phone the column is the fixed dock at the bottom of the
 * screen: `dock` (a line of context) and the button, nothing else.
 */
export function SummaryCard({
  bookingNo,
  fee,
  dock,
  children,
  note,
  ...order
}: Order & {
  bookingNo?: string
  fee: number
  dock?: ReactNode
  children: ReactNode
  note?: ReactNode
}) {
  return (
    <aside className="bk-side">
      <div className="bk-side__card">
        <div className="bk-card__head">
          <span>Таны захиалга</span>
          {bookingNo && <b>№ {bookingNo}</b>}
        </div>
        <OrderRows {...order} />
        <div className="bk-side__total">
          <span>Одоо төлөх урьдчилгаа</span>
          <b>{formatMnt(fee)}</b>
        </div>
        <div className="bk-side__action">{children}</div>
        <p className="bk-side__note">{note ?? 'Урьдчилгаа QPay-р төлснөөр захиалга баталгаажна. Буцаагдахгүй. Үлдэгдлийг газар дээр нь төлнө.'}</p>
      </div>
      <div className="bk-dock">
        {dock}
        {children}
      </div>
    </aside>
  )
}
