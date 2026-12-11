import { createFileRoute, Link } from '@tanstack/react-router'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '~/components/ui/table'
import { formatMnt } from '~/lib/money'
import { getProducts } from '~/lib/server/admin/admin'

export const Route = createFileRoute('/admin/products/')({
  loader: () => getProducts(),
  component: Products,
})

/** At or under this many in stock, the count is flagged as running low. */
const LOW_STOCK_QUANTITY = 10

function stockTone(stockQuantity: number): 'out' | 'low' | undefined {
  if (stockQuantity === 0) return 'out'
  if (stockQuantity <= LOW_STOCK_QUANTITY) return 'low'
  return undefined
}

/** The stock count's pill: plain, red when sold out, amber when running low. */
const stockPillClass =
  'rounded-lg border border-border px-2 py-0.5 text-3xs tracking-wider whitespace-nowrap text-ink-soft uppercase data-[tone=low]:border-warn-line data-[tone=low]:text-warn-strong data-[tone=out]:border-danger-line data-[tone=out]:text-danger'

const mutedClass = 'text-sm text-muted-foreground'

function Products() {
  const products = Route.useLoaderData()

  return (
    <>
      <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <h1 className="text-3xl">Бүтээгдэхүүн</h1>
        <div className="flex items-center gap-3.5">
          <span className={mutedClass}>{products.length} бүтээгдэхүүн</span>
          <Button asChild size="sm">
            <Link to="/admin/products/new">+ Шинэ бүтээгдэхүүн</Link>
          </Button>
        </div>
      </header>

      <Card className="mb-4">
        <Table fit>
          <TableHeader>
            <TableRow>
              <TableHead>Нэр</TableHead>
              <TableHead wide>Ангилал</TableHead>
              <TableHead wide>Хувилбар</TableHead>
              <TableHead>Нөөц</TableHead>
              <TableHead>Үнэ</TableHead>
              <TableHead wide>Төлөв</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {products.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className={mutedClass}>
                  Бүтээгдэхүүн алга.
                </TableCell>
              </TableRow>
            )}
            {products.map((product) => (
              <TableRow key={product.slug}>
                <TableCell>
                  <Link
                    to="/admin/products/$slug"
                    params={{ slug: product.slug }}
                  >
                    {product.name}
                  </Link>
                </TableCell>
                <TableCell wide className={mutedClass}>
                  {product.category ?? '—'}
                </TableCell>
                <TableCell wide>{product.variants}</TableCell>
                <TableCell>
                  <span
                    className={stockPillClass}
                    data-tone={stockTone(product.stock)}
                  >
                    {product.stock}
                  </span>
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatMnt(product.minPrice)}
                </TableCell>
                <TableCell wide>
                  <Badge tone={product.status === 'active' ? 'ok' : 'dead'}>
                    {product.status}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  )
}
