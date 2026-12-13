import { useEffect, useState } from 'react'
import { formatDateTime } from '~/lib/dates'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import {
  COLS,
  CopyButton,
  HINT,
  MONO,
  MUTED,
  PAGE_HEAD,
  PAGE_TITLE,
  STAT_LABEL,
  StatusBadge,
} from '~/components/admin-bits'
import { Alert } from '~/components/ui/alert'
import { Button, buttonVariants } from '~/components/ui/button'
import { Card, CardHeader, CardTitle } from '~/components/ui/card'
import { Spinner } from '~/components/ui/spinner'
import { Table, TableBody, TableCell, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'
import { assert } from '~/lib/assert'
import { formatCountdown } from '~/lib/countdown'
import { formatMnt } from '~/lib/money'
import {
  type InvoiceMethod,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHOD_LOGOS,
} from '~/lib/payment-methods'
import { getAdminInvoice, setOrderStatus } from '~/lib/server/admin/admin'

export const Route = createFileRoute('/admin/invoices/$orderNo')({
  loader: ({ params }) => getAdminInvoice({ data: { orderNo: params.orderNo } }),
  component: InvoiceDetail,
})

/** Re-asking the provider on every tick is throttled server-side anyway. */
const POLL_MS = 3000

/** The countdown only shows whole seconds. */
const CLOCK_TICK_MS = 1000

type Invoice = NonNullable<Awaited<ReturnType<typeof getAdminInvoice>>>

function InvoiceDetail() {
  const invoice = Route.useLoaderData()

  if (!invoice) {
    return (
      <>
        <header className={PAGE_HEAD}>
          <h1 className={PAGE_TITLE}>Нэхэмжлэх олдсонгүй</h1>
        </header>
        <Link to="/admin/invoices">← Буцах</Link>
      </>
    )
  }

  // Keyed so a move to another invoice starts with its own clean state.
  return <InvoiceView key={invoice.orderNo} invoice={invoice} />
}

function InvoiceView({ invoice }: { invoice: Invoice }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pending = invoice.status === 'pending_payment'
  const now = useClock(pending)
  useReloadWhile(pending)

  async function cancel() {
    if (!confirm('Энэ нэхэмжлэхийг цуцлах уу?')) return
    setBusy(true)
    setError(null)
    try {
      await setOrderStatus({ data: { orderNo: invoice.orderNo, status: 'cancelled' } })
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Цуцалж чадсангүй')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className={PAGE_HEAD}>
        <div>
          <p className={MUTED}>
            <Link to="/admin/invoices">Нэхэмжлэх</Link> ›
          </p>
          <h1 className={PAGE_TITLE}>{invoice.orderNo}</h1>
        </div>
        <StatusBadge status={invoice.status} />
      </header>

      {error && <Alert className="mb-3">{error}</Alert>}

      <div className={COLS}>
        <PaymentCard invoice={invoice} now={now} busy={busy} onCancel={cancel} />
        <InvoiceLines invoice={invoice} />
      </div>
    </>
  )
}

function PaymentCard({
  invoice,
  now,
  busy,
  onCancel,
}: {
  invoice: Invoice
  now: number
  busy: boolean
  onCancel: () => void
}) {
  const pending = invoice.status === 'pending_payment'
  const expired = now >= invoice.expiresAt
  const provider = toInvoiceMethod(invoice.payment?.provider ?? 'qpay')

  return (
    <Card className="mb-4 p-(--gutter) text-center">
      <p className={cn(STAT_LABEL, 'inline-flex items-center gap-1.5')}>
        <img src={PAYMENT_METHOD_LOGOS[provider]} alt="" width={18} height={18} className="object-contain" />
        {PAYMENT_METHOD_LABELS[provider]}
      </p>
      <p className="mt-1 mb-3 text-5xl font-bold">{formatMnt(invoice.total)}</p>

      {pending && !expired && (
        <>
          <PaymentPrompt invoice={invoice} provider={provider} />

          <p className="flex items-center justify-center gap-2.5 pt-5 pb-1 text-base text-muted-foreground">
            <Spinner aria-hidden /> Төлбөр хүлээж байна… ·{' '}
            <Countdown msLeft={invoice.expiresAt - now} />
          </p>

          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onCancel}>
            Нэхэмжлэх цуцлах
          </Button>
        </>
      )}

      {pending && expired && (
        <p className={MUTED}>
          Хугацаа дууссан. Удахгүй автоматаар цуцлагдана. Шинээр үүсгэнэ үү.
        </p>
      )}

      {!pending && invoice.payment?.paidAt && (
        <p className="font-semibold text-ok">
          ✓ Төлөгдсөн · {formatDateTime(invoice.payment.paidAt)}
        </p>
      )}

      <p className="mt-4">
        <Link to="/admin/orders/$orderNo" params={{ orderNo: invoice.orderNo }}>
          Захиалгын дэлгэрэнгүй →
        </Link>
      </p>
    </Card>
  )
}

/**
 * Reloads the route's data every POLL_MS while `active`.
 *
 * Polls while the server still says pending — the loader asks the provider
 * each time, and once the window has closed it expires the invoice, which is
 * what ends this. Stopping at the local clock instead could leave it pending
 * if that last check landed inside settleOrder's throttle.
 *
 * Each reload waits for the one before it to finish, so a slow provider
 * cannot stack up overlapping requests the way a fixed interval would.
 */
function useReloadWhile(active: boolean) {
  const router = useRouter()

  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer = window.setTimeout(reload, POLL_MS)

    async function reload() {
      try {
        await router.invalidate()
      } catch (error) {
        // A failed poll is retried on the next tick rather than ending the wait.
        console.error('Invoice poll failed:', error)
      }
      if (!stopped) timer = window.setTimeout(reload, POLL_MS)
    }

    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [active, router])
}

/** The current time in epoch milliseconds, re-read every second while `ticking`. */
function useClock(ticking: boolean): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!ticking) return
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_TICK_MS)
    return () => window.clearInterval(timer)
  }, [ticking])

  return now
}

/** How the customer pays: StorePay asks them in its app, QPay shows a QR. */
function PaymentPrompt({ invoice, provider }: { invoice: Invoice; provider: InvoiceMethod }) {
  const payload = invoice.payment?.payload

  if (provider === 'storepay') {
    return (
      <p className={MUTED}>
        Нэхэмжлэх <strong>{invoice.address.phone}</strong> дугаар руу
        илгээгдлээ. Хэрэглэгч StorePay апп-аараа нэвтэрч баталгаажуулна.
      </p>
    )
  }

  if (!payload?.qrImage) return null

  return (
    <>
      <img
        className="mx-auto mb-3 block rounded-md border border-border bg-background p-2"
        src={`data:image/png;base64,${payload.qrImage}`}
        alt={`QPay QR ${invoice.orderNo}`}
        width={240}
        height={240}
      />
      {payload.shortUrl && (
        <CopyButton
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          label="Төлбөрийн холбоос хуулах"
          text={payload.shortUrl}
        />
      )}
    </>
  )
}

function InvoiceLines({ invoice }: { invoice: Invoice }) {
  return (
    <Card className="mb-4">
      <CardHeader>
        <CardTitle>Мөрүүд</CardTitle>
      </CardHeader>
      {/* Three columns fit a phone, so `fit`: a long product name wraps
          instead of turning the card into a sideways scroller. */}
      <Table fit>
        <TableBody>
          {invoice.items.map((item, index) => (
            <TableRow key={`${item.sku}-${index}`}>
              <TableCell>
                {item.name}
                {item.sku !== 'CUSTOM' && (
                  <>
                    <br />
                    <span className={cn(MUTED, MONO)}>{item.sku}</span>
                  </>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">× {item.qty}</TableCell>
              <TableCell className="text-right whitespace-nowrap tabular-nums">{formatMnt(item.unitPrice * item.qty)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="p-(--gutter)">
        <div className="mt-2 flex justify-between gap-3 border-t border-border pt-3 pb-1.5 text-xl">
          <span>Нийт</span>
          <strong>{formatMnt(invoice.total)}</strong>
        </div>
        <p className={HINT}>
          {formatDateTime(invoice.createdAt)}
          {invoice.createdBy ? ` · ${invoice.createdBy}` : ''}
          {invoice.address.phone ? ` · ${invoice.address.phone}` : ''}
          {invoice.note ? ` · ${invoice.note}` : ''}
        </p>
      </div>
    </Card>
  )
}

/** The payments row stores the method as plain text; only these are ever written. */
function toInvoiceMethod(provider: string): InvoiceMethod {
  assert(Object.hasOwn(PAYMENT_METHOD_LABELS, provider), `unknown payment provider: ${provider}`)
  return provider as InvoiceMethod
}

/**
 * The server renders this with its own clock and the browser hydrates it with
 * a slightly later one, so the seconds can differ; the next tick corrects it.
 */
function Countdown({ msLeft }: { msLeft: number }) {
  return <strong suppressHydrationWarning>{formatCountdown(msLeft)}</strong>
}
