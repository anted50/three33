import type { ReactNode } from 'react'
import { dayOfMonth, formatDuration, localDateOf, monthLabel, shortDay, slotTime } from '~/lib/booking/calendar'
import { formatMnt } from '~/lib/money'
import { cn } from '~/lib/utils'
import { BookingDock } from './shell'

/** The date tile: a black "10-р сар" band over a big "27", in a black frame. */
export function DateTile({ startsAt }: { startsAt: string }) {
  const date = localDateOf(new Date(startsAt))
  return (
    <span className="flex w-16 shrink-0 flex-col items-stretch border border-ink text-center">
      <small className="bg-ink py-0.5 text-3xs tracking-caps text-white uppercase">{monthLabel(date)}</small>
      <b className="py-1 text-5xl leading-cozy font-semibold">{dayOfMonth(date)}</b>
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

/** A label-left, value-right row; consecutive rows are split by a hairline. */
export function KvRow({ k, v, tone, className }: { k: ReactNode; v: ReactNode; tone?: 'ok'; className?: string }) {
  return (
    <div className={cn('flex justify-between gap-3 px-4 py-2.5 text-sm [&+&]:border-t', className)}>
      <span className="text-muted-foreground">{k}</span>
      <b className={cn('text-right font-semibold', tone === 'ok' && 'text-ok')}>{v}</b>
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
function OrderRows({ service, durationMinutes, startsAt, endsAt, price, className }: Order & { className?: string }) {
  const what = service && durationMinutes ? `${service} · ${formatDuration(durationMinutes)}` : (service ?? '—')
  return (
    <>
      <KvRow className={className} k="Үйлчилгээ" v={what} />
      <KvRow className={className} k="Огноо" v={startsAt ? dayOf(startsAt) : '—'} />
      <KvRow className={className} k="Цаг" v={startsAt && endsAt ? timeRange(startsAt, endsAt) : '—'} />
      {price !== null && <KvRow className={className} k="Газар дээр" v={formatMnt(price)} />}
    </>
  )
}

/** A card's header strip: a small uppercase label left, a bold figure or action right. */
export const CARD_HEAD =
  'flex items-center justify-between border-b px-4 py-3 text-2xs tracking-caps text-muted-foreground uppercase [&_b]:font-semibold [&_b]:text-ink'

/** The "ТАНЫ ЗАХИАЛГА" card: what is booked, row by row. */
export function OrderCard({ action, ...order }: Order & { action?: ReactNode }) {
  return (
    <div className="border bg-white">
      <div className={CARD_HEAD}>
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
    <aside className="xl:sticky xl:top-6">
      {/* The summary column is just its dock on a phone. */}
      <div className="hidden border bg-white xl:block">
        <div className={cn(CARD_HEAD, 'px-4.5 py-3.5')}>
          <span>Таны захиалга</span>
          {bookingNo && <b>№ {bookingNo}</b>}
        </div>
        <OrderRows {...order} className="px-4.5 py-3" />
        <div className="flex items-baseline justify-between border-t px-4.5 pt-5 pb-4 text-2xs text-muted-foreground">
          <span>Одоо төлөх урьдчилгаа</span>
          <b className="text-2xl font-semibold text-ink">{formatMnt(fee)}</b>
        </div>
        <div className="px-4.5 [&_[data-slot=button]]:h-11.5 [&_[data-slot=button]]:text-xs">{children}</div>
        <p className="px-4.5 pt-4 pb-4.5 text-2xs leading-relaxed text-muted-foreground">
          {note ?? 'Урьдчилгаа QPay-р төлснөөр захиалга баталгаажна. Буцаагдахгүй. Үлдэгдлийг газар дээр нь төлнө.'}
        </p>
      </div>
      {/* On desktop the summary card above does the dock's job. */}
      <BookingDock className="xl:hidden">
        {dock}
        {children}
      </BookingDock>
    </aside>
  )
}
