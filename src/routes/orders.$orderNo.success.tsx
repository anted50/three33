import { createFileRoute, Link } from '@tanstack/react-router'
import { z } from 'zod'
import { Page } from '~/components/layout'
import { Button } from '~/components/ui/button'
import { buybarClass } from '~/components/product-card'
import { formatAddress } from '~/lib/address'
import { formatMnt } from '~/lib/money'
import { getOrder } from '~/lib/server/orders/queries'
import { cn } from '~/lib/utils'

/** A note in a row of its own, set well apart from what is above and below. */
const crumbsNote = 'pt-5 pb-6 text-base text-muted-foreground lg:pt-7 lg:pb-9'
const totalsRow = 'flex justify-between gap-3'

/** Same access token as the payment page — see checkout.payment.$orderNo.tsx. */
const successSearch = z.object({ t: z.string().max(200).optional() })

export const Route = createFileRoute('/orders/$orderNo/success')({
  validateSearch: successSearch,
  loaderDeps: ({ search }) => ({ t: search.t }),
  loader: ({ params, deps }) =>
    getOrder({ data: { orderNo: params.orderNo, token: deps.t } }),
  component: Success,
})

function Success() {
  const order = Route.useLoaderData()

  if (!order) {
    return (
      <Page>
        <div className="mx-auto w-full max-w-page px-(--gutter)">
          <p className="py-14 text-center text-muted-foreground">Захиалга олдсонгүй.</p>
        </div>
      </Page>
    )
  }

  const address = order.address
  const paid = order.status !== 'pending_payment' && order.status !== 'expired'

  return (
    <Page>
      <div className="mx-auto w-full max-w-page px-(--gutter)">
        <div className="pt-9 pb-3 text-center">
          <div
            className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-ok text-5xl text-white"
            aria-hidden
          >
            ✓
          </div>
          <h1 className="text-3xl">{paid ? 'Захиалга баталгаажлаа' : 'Захиалга хүлээгдэж байна'}</h1>
          <p className={crumbsNote}>Захиалгын дугаар: {order.orderNo}</p>
        </div>

        <ul>
          {order.items.map((item) => (
            <li key={item.sku} className="flex justify-between gap-3 border-b border-border py-2.5">
              <span>
                {item.name} × {item.qty}
              </span>
              <strong>{formatMnt(item.unitPrice * item.qty)}</strong>
            </li>
          ))}
        </ul>

        <div className="py-4">
          <div className={cn(totalsRow, 'py-1.5')}>
            <span>Дүн</span>
            <strong>{formatMnt(order.subtotal)}</strong>
          </div>
          <div className={cn(totalsRow, 'py-1.5')}>
            <span>Хүргэлт</span>
            <strong>
              {order.shippingFee === 0 ? 'Үнэгүй' : formatMnt(order.shippingFee)}
            </strong>
          </div>
          <div className={cn(totalsRow, 'mt-2 border-t border-border pt-3 pb-1.5 text-xl')}>
            <span>Нийт</span>
            <strong>{formatMnt(order.total)}</strong>
          </div>
        </div>

        <div className="mt-8 border-t border-border py-8 text-ink-soft">
          <h2 className="mb-4 text-xl">Хүргэлтийн хаяг</h2>
          <p>
            {address.name} · {address.phone}
            <br />
            {formatAddress(address)}
          </p>
          {order.note && <p className={crumbsNote}>Тэмдэглэл: {order.note}</p>}
        </div>

        <div className={buybarClass}>
          <Button asChild variant="outline">
            <Link to="/products">Үргэлжлүүлэн худалдан авах</Link>
          </Button>
        </div>
      </div>
    </Page>
  )
}
