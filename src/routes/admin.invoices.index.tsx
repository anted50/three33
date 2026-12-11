import { createFileRoute, Link } from '@tanstack/react-router'
import { formatDateTime } from '~/lib/dates'
import { StatusBadge } from '~/components/admin-bits'
import { mutedClass, pageHeadClass, pageTitleClass } from '~/components/admin-booking'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { assert } from '~/lib/assert'
import { formatMnt } from '~/lib/money'
import { type InvoiceMethod, PAYMENT_METHOD_LABELS } from '~/lib/payment-methods'
import { getAdminInvoices } from '~/lib/server/admin/admin'

export const Route = createFileRoute('/admin/invoices/')({
  loader: () => getAdminInvoices(),
  component: Invoices,
})

type InvoiceRow = Awaited<ReturnType<typeof getAdminInvoices>>[number]

/**
 * Invoices issued from here, newest first — unpaid ones included, unlike the
 * orders list, because an admin who just made one is waiting on it.
 */
function Invoices() {
  const invoices = Route.useLoaderData()

  return (
    <>
      <header className={pageHeadClass}>
        <div>
          <h1 className={pageTitleClass}>Нэхэмжлэх</h1>
        </div>
        <Button asChild size="sm">
          <Link to="/admin/invoices/new">+ Шинэ нэхэмжлэх</Link>
        </Button>
      </header>

      <Card className="mb-4">
        {invoices.length === 0 ? (
          <p className={`${mutedClass} p-(--gutter)`}>
            Нэхэмжлэх алга. «Шинэ нэхэмжлэх» дарж эхэлнэ үү.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Дугаар</TableHead>
                <TableHead>Огноо</TableHead>
                <TableHead>Хэлбэр</TableHead>
                <TableHead>Утас</TableHead>
                <TableHead>Үүсгэсэн</TableHead>
                <TableHead>Дүн</TableHead>
                <TableHead>Төлөв</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((invoice) => (
                <InvoiceTableRow key={invoice.orderNo} invoice={invoice} />
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </>
  )
}

function InvoiceTableRow({ invoice }: { invoice: InvoiceRow }) {
  return (
    <TableRow>
      <TableCell>
        <Link
          to="/admin/invoices/$orderNo"
          params={{ orderNo: invoice.orderNo }}
        >
          {invoice.orderNo}
        </Link>
      </TableCell>
      <TableCell className={mutedClass}>
        {formatDateTime(invoice.createdAt)}
      </TableCell>
      <TableCell>{invoice.provider ? methodLabel(invoice.provider) : '—'}</TableCell>
      <TableCell className={`${mutedClass} tabular-nums`}>{invoice.phone || '—'}</TableCell>
      <TableCell className={mutedClass}>{invoice.createdBy ?? '—'}</TableCell>
      <TableCell className="tabular-nums">{formatMnt(invoice.total)}</TableCell>
      <TableCell>
        <StatusBadge status={invoice.status} />
      </TableCell>
    </TableRow>
  )
}

/** The payments row stores the method as plain text; only these are ever written. */
function methodLabel(provider: string): string {
  assert(Object.hasOwn(PAYMENT_METHOD_LABELS, provider), `unknown payment provider: ${provider}`)
  return PAYMENT_METHOD_LABELS[provider as InvoiceMethod]
}
