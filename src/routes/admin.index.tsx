import { createFileRoute, Link } from '@tanstack/react-router'
import { addDays, localDateOf, shortDay, slotTime, todayUb } from '~/lib/booking/calendar'
import { formatDate } from '~/lib/dates'
import { formatMnt } from '~/lib/money'
import { sizeSuffix } from '~/lib/product-name'
import { getDashboard } from '~/lib/server/admin/admin'
import { COLS, MUTED, NOWRAP, NUM, STATUS_LABEL } from '~/components/admin-bits'
import {
  BarSpark,
  Donut,
  GoalBar,
  LineSpark,
} from '~/components/admin-charts'
import { Button } from '~/components/ui/button'
import { Card, CardHeader, CardTitle } from '~/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'

export const Route = createFileRoute('/admin/')({
  loader: () => getDashboard(),
  component: Dashboard,
})

type DashboardData = Awaited<ReturnType<typeof getDashboard>>

/** The best-sellers card lists and charts this many; the donut has room for four. */
const BEST_SHOWN_MAX = 3

/** At or under this many units a variant is flagged as running low. */
const STOCK_LOW_MAX = 10

/** "Бүгдийг үзэх" in a card's head: a compact black button that is a link. */
const VIEW_ALL_CLASS = 'min-h-8 px-3 text-xs tracking-normal whitespace-nowrap'

/** The stock count's pill: smaller type than a status badge, in capitals. */
const STOCK_PILL_CLASS =
  'rounded-lg border border-border px-2 py-0.5 text-3xs tracking-wider whitespace-nowrap text-ink-soft uppercase'

/** The card's empty line. */
const EMPTY_CLASS = cn(MUTED, 'p-(--gutter)')

/** A metric card: shorter on a phone, so all three fit on about one screen. */
const METRIC_CLASS = 'flex flex-col gap-3.5 px-(--gutter) py-4.5 md:gap-4.5 md:p-(--gutter)'

const METRIC_SUB = 'text-2xs tracking-wider text-muted-foreground uppercase'

const METRIC_VALUE = 'text-5xl leading-none font-bold tracking-tight whitespace-nowrap tabular-nums'

function Dashboard() {
  const data = Route.useLoaderData()

  return (
    <>
      <MetricCards data={data} />

      <div className={cn(COLS, 'xl:grid-cols-2')}>
        <UpcomingBookings bookings={data.upcomingBookings} />
        <LatestBookings bookings={data.latestBookings} />
      </div>

      <div className={cn(COLS, 'xl:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]')}>
        <BestSellers best={data.best} bestTotal={data.bestTotal} />
        <RecentOrders recent={data.recent} />
      </div>

      <LowStock lowStock={data.lowStock} />
    </>
  )
}

/** Three metric cards across the top, per the frame. */
function MetricCards({ data }: { data: DashboardData }) {
  return (
    <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
      <Card className={METRIC_CLASS}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="mb-1 text-lg">Нийт борлуулалт</CardTitle>
            <p className={METRIC_SUB}>ЭНЭ САР</p>
          </div>
          <p className={METRIC_VALUE}>{formatMnt(data.revenueThisMonth)}</p>
        </div>
        <BarSpark values={data.salesSeries} />
      </Card>

      <Card className={METRIC_CLASS}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="mb-1 text-lg">Хэрэглэгч</CardTitle>
            <p className={METRIC_SUB}>ЭНЭ САР</p>
          </div>
          <p className={METRIC_VALUE}>{data.customersThisMonth}</p>
        </div>
        <LineSpark values={data.customerSeries} />
      </Card>

      <Card className={METRIC_CLASS}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="mb-1 text-lg">Захиалга</CardTitle>
            <p className={METRIC_SUB}>
              САРЫН ЗОРИЛТ : {data.orderGoal.toLocaleString('en-US')}
            </p>
          </div>
          <p className={METRIC_VALUE}>{data.ordersThisMonth}</p>
        </div>
        <div className="mt-auto">
          <p className="mb-2 text-xs text-muted-foreground">{data.ordersLeft} үлдсэн</p>
          <GoalBar value={data.ordersThisMonth} goal={data.orderGoal} />
        </div>
      </Card>
    </div>
  )
}

/** Best selling, the narrow left column. */
function BestSellers({
  best,
  bestTotal,
}: {
  best: DashboardData['best']
  bestTotal: number
}) {
  const top = best.slice(0, BEST_SHOWN_MAX)

  return (
    <Card className="mb-4 flex flex-col">
      <div className="border-b border-border p-(--gutter)">
        <CardTitle className="mb-1 text-lg">Шилдэг борлуулалт</CardTitle>
        <p className={METRIC_SUB}>ЭНЭ САР</p>
      </div>

      <div className="p-(--gutter)">
        <p className="mb-4.5 text-4xl font-bold tracking-tighter tabular-nums">
          {formatMnt(bestTotal)}
          {/* The label under the figure, in the metric cards' small capitals,
              so a narrow column does not break "— нийт борлуулалт" across
              three lines. */}
          <span className="mt-1.5 block text-2xs font-normal tracking-wider text-muted-foreground uppercase">
            нийт борлуулалт
          </span>
        </p>

        {top.length === 0 ? (
          <p className={MUTED}>Энэ сард борлуулалт хараахан алга.</p>
        ) : (
          <>
            {/* Pill rows, as in the frame. */}
            <ul className="mb-5.5 flex flex-col gap-2">
              {top.map((row) => (
                <li
                  key={row.name}
                  className="rounded-full border border-border px-3.5 py-1.5 text-sm text-ink-soft"
                >
                  {row.name} · <strong className="text-foreground tabular-nums">{formatMnt(row.revenue)}</strong>
                </li>
              ))}
            </ul>

            <Donut
              slices={top.map((row) => ({
                label: row.name,
                value: row.revenue,
              }))}
            />
          </>
        )}
      </div>
    </Card>
  )
}

type DashboardBooking = DashboardData['upcomingBookings'][number]

/** "Өнөөдөр 14:30", "Маргааш 10:00", else "12.03 Пүрэв 14:30" — in Ulaanbaatar time. */
function whenLabel(startsAt: Date | string): string {
  const date = localDateOf(new Date(startsAt))
  const today = todayUb()
  const day = date === today ? 'Өнөөдөр' : date === addDays(today, 1) ? 'Маргааш' : shortDay(date)
  return `${day} ${slotTime(startsAt)}`
}

/** Opens the bookings page on that day with this booking selected. */
function BookingLink({ booking, children }: { booking: DashboardBooking; children: React.ReactNode }) {
  const day = localDateOf(new Date(booking.startsAt))
  return (
    <Link
      to="/admin/bookings"
      search={{ from: day, to: day, id: booking.id, show: booking.status === 'cancelled' ? 'cancelled' : undefined }}
    >
      {children}
    </Link>
  )
}

/** The next clients, soonest first; one in the chair now is marked so. */
function UpcomingBookings({ bookings }: { bookings: DashboardBooking[] }) {
  const now = Date.now()
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Дараагийн цаг захиалга</CardTitle>
        <Button asChild size="sm" className={VIEW_ALL_CLASS}>
          <Link to="/admin/bookings">Бүгдийг үзэх</Link>
        </Button>
      </CardHeader>

      {bookings.length === 0 ? (
        <p className={EMPTY_CLASS}>Дараагийн захиалга алга.</p>
      ) : (
        <Table fit>
          <TableHeader>
            <TableRow>
              <TableHead>Цаг</TableHead>
              <TableHead>Үйлчлүүлэгч</TableHead>
              <TableHead wide>Үйлчилгээ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bookings.map((b) => (
              <TableRow key={b.id}>
                <TableCell className={NOWRAP}>
                  {new Date(b.startsAt).getTime() <= now ? <strong>Одоо</strong> : whenLabel(b.startsAt)}
                </TableCell>
                <TableCell>
                  <BookingLink booking={b}>{b.customerName}</BookingLink>
                  <div className={MUTED}>{b.customerPhone}</div>
                </TableCell>
                <TableCell wide className={MUTED}>{b.serviceName}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

/** The newest bookings made, online or entered in admin, with their state now. */
function LatestBookings({ bookings }: { bookings: DashboardBooking[] }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Сүүлийн цаг захиалга</CardTitle>
        <Button asChild size="sm" className={VIEW_ALL_CLASS}>
          <Link to="/admin/bookings" search={{ show: 'all' }}>Бүгдийг үзэх</Link>
        </Button>
      </CardHeader>

      {bookings.length === 0 ? (
        <p className={EMPTY_CLASS}>Цаг захиалга алга.</p>
      ) : (
        <Table fit>
          <TableHeader>
            <TableRow>
              <TableHead>Үйлчлүүлэгч</TableHead>
              <TableHead>Цаг</TableHead>
              <TableHead wide>Эх сурвалж</TableHead>
              <TableHead wide>Төлөв</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {bookings.map((b) => (
              <TableRow key={b.id}>
                <TableCell>
                  <BookingLink booking={b}>{b.customerName}</BookingLink>
                  <div className={MUTED}>{b.serviceName}</div>
                </TableCell>
                <TableCell className={NOWRAP}>{whenLabel(b.startsAt)}</TableCell>
                <TableCell wide className={MUTED}>{b.source === 'online' ? 'Онлайн' : 'Гараар'}</TableCell>
                <TableCell wide className={MUTED}>{b.status === 'cancelled' ? 'Цуцалсан' : 'Баталгаажсан'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

/** Recent orders, the wide right column. */
function RecentOrders({ recent }: { recent: DashboardData['recent'] }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Сүүлийн захиалга</CardTitle>
        <Button asChild size="sm" className={VIEW_ALL_CLASS}>
          <Link to="/admin/orders">Бүгдийг үзэх</Link>
        </Button>
      </CardHeader>

      {recent.length === 0 ? (
        <p className={EMPTY_CLASS}>Захиалга алга.</p>
      ) : (
        <Table fit>
          <TableHeader>
            <TableRow>
              <TableHead>Бараа</TableHead>
              <TableHead wide>Огноо</TableHead>
              <TableHead>Дүн</TableHead>
              <TableHead wide>Төлөв</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {recent.map((order) => (
              <TableRow key={order.orderNo}>
                <TableCell>
                  <Link
                    to="/admin/orders/$orderNo"
                    params={{ orderNo: order.orderNo }}
                  >
                    {order.item ?? order.orderNo}
                  </Link>
                  {order.lines > 1 && (
                    <span className={MUTED}> +{order.lines - 1}</span>
                  )}
                </TableCell>
                <TableCell wide className={MUTED}>
                  {formatDate(order.createdAt)}
                </TableCell>
                <TableCell className={NUM}>{formatMnt(order.total)}</TableCell>
                <TableCell wide className={MUTED}>
                  {STATUS_LABEL[order.status]}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

/**
 * Kept from the previous dashboard, below the frame's content: a shop needs
 * to see what is about to run out, and nothing else surfaces it.
 */
function LowStock({ lowStock }: { lowStock: DashboardData['lowStock'] }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Дуусаж буй нөөц</CardTitle>
        <Button asChild size="sm" className={VIEW_ALL_CLASS}>
          <Link to="/admin/products">Бүгд</Link>
        </Button>
      </CardHeader>

      {/* The list is the lowest-stocked active variants, so it is only
          empty when the shop has nothing on sale at all. */}
      {lowStock.length === 0 ? (
        <p className={EMPTY_CLASS}>Идэвхтэй бараа алга.</p>
      ) : (
        <Table fit>
          <TableHeader>
            <TableRow>
              <TableHead>Бүтээгдэхүүн</TableHead>
              <TableHead wide>SKU</TableHead>
              <TableHead>Үлдэгдэл</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lowStock.map((variant) => (
              <TableRow key={variant.sku}>
                <TableCell>
                  <Link
                    to="/admin/products/$slug"
                    params={{ slug: variant.slug }}
                  >
                    {variant.name}
                    {sizeSuffix(variant.name, variant.size)}
                  </Link>
                </TableCell>
                <TableCell wide className={cn(MUTED, 'text-xs break-all')}>{variant.sku}</TableCell>
                <TableCell>
                  <span className={cn(STOCK_PILL_CLASS, STOCK_PILL_TONE[stockTone(variant.stockQty)])}>
                    {variant.stockQty}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  )
}

type StockTone = 'out' | 'low' | 'ok'

/** Out of stock reads red, running low amber, healthy stays plain. */
const STOCK_PILL_TONE: Record<StockTone, string> = {
  out: 'border-danger-line text-danger',
  low: 'border-warn-line text-warn-strong',
  ok: '',
}

function stockTone(stockQty: number): StockTone {
  if (stockQty === 0) return 'out'
  if (stockQty <= STOCK_LOW_MAX) return 'low'
  return 'ok'
}
