import { useState } from 'react'
import { usePostHog } from '@posthog/react'
import { formatDateTime } from '~/lib/dates'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import type { OrderStatus } from '~/db/schema'
import { assert } from '~/lib/assert'
import { formatAddress } from '~/lib/address'
import { formatMnt } from '~/lib/money'
import type { ReceiptOutcome } from '~/lib/server/orders/receipt'
import {
  getOrderDetail,
  sendOrderReceiptNow,
  setOrderStatus,
} from '~/lib/server/admin/admin'
import {
  COLS,
  CopyButton,
  MUTED,
  NUM,
  PAGE_HEAD,
  PAGE_TITLE,
  STATUS_LABEL,
  STAT_LABEL,
  StatusBadge,
} from '~/components/admin-bits'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card, CardHeader, CardTitle } from '~/components/ui/card'
import { Table, TableBody, TableCell, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'

/** A panel of the page: bordered, with the gutter inside it. */
const PANEL_CLASS = 'mb-4 p-(--gutter)'

/** A row of the order's totals, label left, figure right. */
const TOTALS_ROW_CLASS = 'flex justify-between gap-3 py-1.5'

/** A row of the shipping list: a small label, then its value. */
const SHIP_LABEL_CLASS = 'pt-0.5 text-xs text-muted-foreground'

const SHIP_ROW_CLASS = 'grid grid-cols-[96px_minmax(0,1fr)] gap-3 border-b border-line-soft py-2.5 text-base last:border-b-0'

export const Route = createFileRoute('/admin/orders/$orderNo')({
  loader: ({ params }) => getOrderDetail({ data: { orderNo: params.orderNo } }),
  component: OrderDetail,
})

/**
 * The fulfilment happy path, as a rail. Terminal states (cancelled, expired,
 * refunded) are not steps on it — they get a greyed-out rail plus the badge in
 * the header, rather than being squeezed into a linear progression they left.
 */
const TRACK: Array<{ status: OrderStatus; label: string }> = [
  { status: 'pending_payment', label: 'Төлбөр' },
  { status: 'paid', label: 'Төлөгдсөн' },
  { status: 'processing', label: 'Бэлтгэж буй' },
  { status: 'shipped', label: 'Илгээсэн' },
  { status: 'delivered', label: 'Хүргэгдсэн' },
]

/**
 * Statuses whose money has landed, mirroring isPaid() in orders/state.ts — the
 * receipt says the order is confirmed, so it is only offered once that is true.
 * The server checks this too; here it just keeps the button from being armed.
 */
const RECEIPT_STATUSES: OrderStatus[] = [
  'paid',
  'processing',
  'shipped',
  'delivered',
]

/** Every outcome sendOrderReceiptNow can report, in the admin's language. */
const RECEIPT_NOTE: Record<ReceiptOutcome, string> = {
  sent: '✓ Баримт илгээлээ',
  no_email: 'И-мэйл хаяг бүртгэгдээгүй байна',
  not_found: 'Захиалга олдсонгүй',
  mail_disabled: 'И-мэйл тохиргоо дутуу байна (RESEND_API_KEY)',
}

/** What setOrderStatus accepts: an order only starts out pending payment. */
type SettableStatus = Exclude<OrderStatus, 'pending_payment'>

/**
 * Mirrors the server-side state machine so the UI only offers legal moves.
 * The server still asserts — this is convenience, not enforcement.
 */
const NEXT: Partial<Record<OrderStatus, SettableStatus[]>> = {
  paid: ['processing', 'cancelled', 'refunded'],
  processing: ['shipped', 'cancelled', 'refunded'],
  shipped: ['delivered', 'refunded'],
  delivered: ['refunded'],
  pending_payment: ['cancelled'],
}

type Order = NonNullable<Awaited<ReturnType<typeof getOrderDetail>>>

function OrderDetail() {
  const order = Route.useLoaderData()

  if (!order) {
    return (
      <>
        <header className={PAGE_HEAD}>
          <h1 className={PAGE_TITLE}>Захиалга олдсонгүй</h1>
        </header>
        <Link to="/admin/orders">← Буцах</Link>
      </>
    )
  }

  // Keyed so a move to another order starts with its own clean error state.
  return <OrderView key={order.orderNo} order={order} />
}

function OrderView({ order }: { order: Order }) {
  const posthog = usePostHog()
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const moves = NEXT[order.status] ?? []

  async function move(status: SettableStatus) {
    assert(moves.includes(status), `move: ${order.status} → ${status} is not offered`)
    setBusy(true)
    setError(null)
    try {
      await setOrderStatus({ data: { orderNo: order.orderNo, status } })
      posthog?.capture('order_status_updated', {
        next_status: status,
        previous_status: order.status,
      })
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Алдаа гарлаа')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className={PAGE_HEAD}>
        <div>
          <p className={MUTED}>
            <Link to="/admin/orders">Захиалга</Link> ›
          </p>
          <h1 className={PAGE_TITLE}>{order.orderNo}</h1>
        </div>
        <StatusBadge status={order.status} />
      </header>

      {error && <Alert className="mb-3">{error}</Alert>}

      <Card className={PANEL_CLASS}>
        <p className={STAT_LABEL}>Явц</p>
        <Track status={order.status} />
      </Card>

      {moves.length > 0 && (
        <StatusMoves moves={moves} busy={busy} onMove={move} />
      )}

      <div className={COLS}>
        <OrderItems order={order} />

        <Card className={PANEL_CLASS}>
          <ShippingDetails order={order} />
          <PaymentDetails payment={order.payment} />
          <ReceiptSender order={order} />
        </Card>
      </div>
    </>
  )
}

function StatusMoves({
  moves,
  busy,
  onMove,
}: {
  moves: SettableStatus[]
  busy: boolean
  onMove: (status: SettableStatus) => void
}) {
  return (
    <Card className={PANEL_CLASS}>
      <p className={STAT_LABEL}>Төлөв өөрчлөх</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {moves.map((next) => (
          <Button
            key={next}
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onMove(next)}
          >
            {STATUS_LABEL[next]}
          </Button>
        ))}
      </div>
    </Card>
  )
}

function Track({ status }: { status: OrderStatus }) {
  const dead =
    status === 'cancelled' || status === 'expired' || status === 'refunded'
  const reached = TRACK.findIndex((step) => step.status === status)

  return (
    <div className="flex gap-1.5 pt-1 pb-3.5">
      {TRACK.map((step, index) => {
        const done = !dead && index <= reached
        return (
          <div
            key={step.status}
            className={cn(
              'flex-1 text-center text-2xs text-muted-foreground',
              done && 'font-semibold text-ink',
            )}
          >
            <div
              className={cn(
                'mb-1.5 h-0.75 rounded-full bg-border',
                dead && 'bg-line-strong',
                done && 'bg-brand',
              )}
            />
            {step.label}
          </div>
        )
      })}
    </div>
  )
}

function OrderItems({ order }: { order: Order }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Бараа</CardTitle>
      </CardHeader>
      <Table>
        <TableBody>
          {/* Keyed by position too: every custom invoice line has the SKU
              CUSTOM, so the SKU alone repeats within one order. */}
          {order.items.map((item, index) => (
            <TableRow key={`${item.sku}-${index}`}>
              <TableCell>
                {item.name}
                <br />
                <span className={MUTED}>{item.sku}</span>
              </TableCell>
              <TableCell>× {item.qty}</TableCell>
              <TableCell>{formatMnt(item.unitPrice * item.qty)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="p-(--gutter)">
        <div className={TOTALS_ROW_CLASS}>
          <span>Дүн</span>
          <strong>{formatMnt(order.subtotal)}</strong>
        </div>
        <div className={TOTALS_ROW_CLASS}>
          <span>Хүргэлт</span>
          <strong>{formatShippingFee(order.shippingFee)}</strong>
        </div>
        <div className={cn(TOTALS_ROW_CLASS, 'mt-2 border-t border-border pt-3 text-xl')}>
          <span>Нийт</span>
          <strong>{formatMnt(order.total)}</strong>
        </div>
      </div>
    </Card>
  )
}

function formatShippingFee(shippingFee: number): string {
  return shippingFee === 0 ? 'Үнэгүй' : formatMnt(shippingFee)
}

function ShippingDetails({ order }: { order: Order }) {
  const { address } = order

  return (
    <>
      <p className={STAT_LABEL}>Хүргэлт</p>

      {/*
        The address is what actually gets a parcel to a door in Ulaanbaatar,
        where there are no street numbers in the western sense: district,
        khoroo and the building/entrance line all matter, so each is labelled
        rather than run together into one blob.
      */}
      <dl>
        {address.name && (
          <div className={SHIP_ROW_CLASS}>
            <dt className={SHIP_LABEL_CLASS}>Хүлээн авагч</dt>
            <dd>{address.name}</dd>
          </div>
        )}
        <div className={SHIP_ROW_CLASS}>
          <dt className={SHIP_LABEL_CLASS}>Утас</dt>
          <dd>
            <a href={`tel:+976${address.phone}`} className="font-semibold tabular-nums">
              {address.phone}
            </a>
          </dd>
        </div>
        <div className={SHIP_ROW_CLASS}>
          <dt className={SHIP_LABEL_CLASS}>Хаяг</dt>
          <dd className="whitespace-pre-wrap">{formatAddress(address)}</dd>
        </div>
        <div className={SHIP_ROW_CLASS}>
          <dt className={SHIP_LABEL_CLASS}>Хүргэлт</dt>
          <dd className={NUM}>{formatShippingFee(order.shippingFee)}</dd>
        </div>
        {address.email && (
          <div className={SHIP_ROW_CLASS}>
            <dt className={SHIP_LABEL_CLASS}>И-мэйл</dt>
            <dd>{address.email}</dd>
          </div>
        )}
        {order.note && (
          <div className={SHIP_ROW_CLASS}>
            <dt className={SHIP_LABEL_CLASS}>Тэмдэглэл</dt>
            <dd>{order.note}</dd>
          </div>
        )}
      </dl>

      {/*
        One click to get the whole address into a courier's app or an SMS.
        Retyping a Mongolian address by hand is where parcels go wrong.
      */}
      <CopyButton
        className="mt-3 rounded-md border border-border bg-white px-2.5 py-1.5 text-xs text-ink-soft hover:border-brand hover:text-brand"
        label="Хаяг хуулах"
        text={[address.name, address.phone, formatAddress(address), order.orderNo]
          .filter(Boolean)
          .join('\n')}
      />
    </>
  )
}

function PaymentDetails({ payment }: { payment: Order['payment'] }) {
  return (
    <>
      <p className={cn(STAT_LABEL, 'mt-6')}>Төлбөр</p>
      {payment ? (
        <p className={cn(MUTED, 'text-xs break-all')}>
          {payment.status} · {payment.provider}
          <br />
          invoice: {payment.invoiceId ?? '—'}
          <br />
          payment: {payment.paymentId ?? '—'}
          <br />
          {payment.paidAt ? formatDateTime(payment.paidAt) : 'төлөгдөөгүй'}
        </p>
      ) : (
        <p className={MUTED}>Төлбөрийн бичлэг алга.</p>
      )}
    </>
  )
}

/**
 * The receipt goes out automatically when the order settles, but that send
 * is best-effort and silent when it fails — so this is how an order that
 * never got one is put right, without a redeploy or a SQL console.
 */
function ReceiptSender({ order }: { order: Order }) {
  const [mailBusy, setMailBusy] = useState(false)
  const [mailNote, setMailNote] = useState<string | null>(null)

  const receiptEmail = order.address.email
  const receiptReady = RECEIPT_STATUSES.includes(order.status)

  async function sendReceipt() {
    setMailBusy(true)
    setMailNote(null)
    try {
      const { outcome } = await sendOrderReceiptNow({
        data: { orderNo: order.orderNo },
      })
      setMailNote(RECEIPT_NOTE[outcome])
    } catch (err) {
      setMailNote(err instanceof Error ? err.message : 'Алдаа гарлаа')
    } finally {
      setMailBusy(false)
    }
  }

  return (
    <>
      <p className={cn(STAT_LABEL, 'mt-6')}>Баримт</p>
      {receiptEmail ? (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mailBusy || !receiptReady}
            onClick={sendReceipt}
          >
            {mailBusy ? 'Илгээж байна…' : 'Баримт и-мэйлээр илгээх'}
          </Button>
          <p className={cn(MUTED, 'mt-2')}>
            {mailNote ??
              (receiptReady
                ? `${receiptEmail} рүү илгээнэ.`
                : 'Төлбөр төлөгдсөний дараа илгээх боломжтой.')}
          </p>
        </>
      ) : (
        <p className={MUTED}>
          И-мэйл хаяг бүртгэгдээгүй тул баримт илгээх боломжгүй.
        </p>
      )}
    </>
  )
}
