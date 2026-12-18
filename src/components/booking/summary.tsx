import type { ReactNode } from 'react'
import { ARRIVE_LABEL, ARRIVE_NOTE, dayOfMonth, localDateOf, monthLabel, shortDay, slotTime } from '~/lib/booking/calendar'
import { formatMnt } from '~/lib/money'
import { cn } from '~/lib/utils'
import { CloseIcon } from './icons'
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

/** One time in the order: its service, when, and the service's full price (paid at the shop). */
export interface OrderItem {
  service: string
  startsAt: string
  /** The service's own price, paid in full at the shop. Null = not shown. */
  price: number | null
  /** Shown as an ×, to take the time out of the cart. */
  onRemove?: () => void
}

interface Order {
  items: OrderItem[]
}

/**
 * One block per time — the service and its full price, then the day and
 * start — and the arrival note once any time is picked. The time is the
 * start alone, never a range (see ARRIVE_NOTE).
 */
function OrderRows({ items, className }: Order & { className?: string }) {
  if (items.length === 0) {
    return <KvRow className={className} k="Цаг" v="—" />
  }
  return (
    <>
      {items.map((item) => (
        <div key={item.startsAt} className={cn('flex items-start justify-between gap-3 px-4 py-2.5 text-sm [&+&]:border-t', className)}>
          <div className="flex min-w-0 flex-col gap-0.5">
            <b className="font-semibold">{item.service}</b>
            <span className="text-xs text-muted-foreground tabular-nums">
              {dayOf(item.startsAt)} · {slotTime(item.startsAt)}
            </span>
          </div>
          <div className="flex shrink-0 items-start gap-2">
            {item.price !== null && (
              <div className="flex flex-col items-end gap-0.5">
                <b className="font-semibold">{formatMnt(item.price)}</b>
                <span className="text-3xs text-muted-foreground uppercase">Газар дээр</span>
              </div>
            )}
            {item.onRemove && (
              <button
                type="button"
                className="-m-1 p-1 text-muted-foreground xl:hover:text-ink"
                aria-label={`${slotTime(item.startsAt)}-г хасах`}
                onClick={item.onRemove}
              >
                <CloseIcon />
              </button>
            )}
          </div>
        </div>
      ))}
      <KvRow className={cn(className, 'border-t')} k={ARRIVE_LABEL} v={ARRIVE_NOTE} />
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
  feeEach,
  dock,
  children,
  note,
  ...order
}: Order & {
  bookingNo?: string
  /** What is paid now: one booking fee per time. */
  fee: number
  /** The fee for one time; with several times it is shown as "2 × 10,000₮". */
  feeEach?: number
  dock?: ReactNode
  children: ReactNode
  note?: ReactNode
}) {
  const count = order.items.length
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
          <span className="flex flex-col gap-0.5">
            <span>Урьдчилгаа · одоо төлөх</span>
            {feeEach !== undefined && count > 1 && (
              <span className="tabular-nums">
                {count} × {formatMnt(feeEach)}
              </span>
            )}
          </span>
          <b className="text-2xl font-semibold text-ink">{formatMnt(fee)}</b>
        </div>
        <div data-density="compact" className="px-4.5">
          {children}
        </div>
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
