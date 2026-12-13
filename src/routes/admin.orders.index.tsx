import { useRef, useState } from 'react'
import { formatDate } from '~/lib/dates'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { z } from 'zod'
import { assert } from '~/lib/assert'
import { formatAddress } from '~/lib/address'
import { formatMnt } from '~/lib/money'
import { exportOrders, getOrders } from '~/lib/server/admin/admin'
import { MUTED, NUM, PAGE_HEAD, PAGE_TITLE, STATUS_LABEL, StatusBadge } from '~/components/admin-bits'
import { ChevronLeftIcon, ChevronRightIcon } from '~/components/admin-icons'
import { ScrollTrack } from '~/components/scroll-track'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'

/**
 * Status filters as browser-style tabs over the list. The open tab is boxed,
 * with the accent along its top and red text, and has no rule under it, so
 * it runs into the list; the closed ones sit on the rule.
 */
const TAB_CLASS =
  'flex-none rounded-t-md border border-b-border border-transparent border-t-2 px-3 pt-2.5 pb-2 text-2xs leading-snug font-medium tracking-widest whitespace-nowrap text-muted-foreground uppercase transition-colors focus-visible:-outline-offset-3 lg:px-4 lg:pt-2.5 lg:pb-2.5 lg:text-xs hover:not-data-[active=true]:bg-surface hover:not-data-[active=true]:text-ink data-[active=true]:border-border data-[active=true]:border-t-brand data-[active=true]:border-b-transparent data-[active=true]:bg-white data-[active=true]:font-semibold data-[active=true]:text-brand'

/** The page-forward and -back buttons: small, square, a neutral hover. */
const PAGER_BUTTON_CLASS =
  'inline-flex size-9 flex-none items-center justify-center rounded-md border border-border bg-white text-muted-foreground hover:not-disabled:border-ink hover:not-disabled:bg-surface hover:not-disabled:text-ink disabled:cursor-not-allowed disabled:text-line-strong'

/** A date field in the toolbar: no margin of its own, and on a phone it shrinks with the row. */
const DATE_FIELD_CLASS = 'mb-0 max-sm:min-w-0 max-sm:flex-1'

/** The compact 36px control height the toolbar's button shares. */
const DATE_INPUT_CLASS = 'w-auto max-sm:w-full max-sm:px-1.5'

/** "Огноо цэвэрлэх": text that acts like a link. */
const LINKISH_CLASS = 'pt-1.5 text-xs text-muted-foreground'

const searchSchema = z.object({
  status: z.string().max(32).optional(),
  dateFrom: z.string().max(10).optional(),
  dateTo: z.string().max(10).optional(),
  page: z.number().int().min(1).optional(),
})

export const Route = createFileRoute('/admin/orders/')({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({
    status: search.status,
    dateFrom: search.dateFrom,
    dateTo: search.dateTo,
    page: search.page,
  }),
  loader: ({ deps }) => getOrders({ data: deps }),
  component: Orders,
})

/**
 * Ordered by how often a shop actually filters, not by the enum. "all" excludes
 * cancelled and expired checkouts — those two rail items are how you reach them.
 * Unpaid checkouts aren't listed at all, so they get no entry.
 */
const FILTERS = [
  'all',
  'paid',
  'processing',
  'shipped',
  'delivered',
  'cancelled',
  'expired',
] as const

function Orders() {
  const { rows, total, page, pageSize } = Route.useLoaderData()
  const { status, dateFrom, dateTo } = Route.useSearch()

  return (
    <>
      <header className={PAGE_HEAD}>
        <h1 className={PAGE_TITLE}>Захиалга</h1>
      </header>

      {/*
        Status filters as tabs over the list, like a browser's: the open one
        joins the page under it, so the filter reads as "which list this is".
        A left rail here stood a second sidebar beside the section nav.
      */}
      <div className="flex min-w-0 flex-col">
        <StatusTabs active={status ?? 'all'} />

        <div className="min-w-0">
          <OrdersToolbar status={status} dateFrom={dateFrom} dateTo={dateTo} />

          {/* A seven-column table can outgrow its card on a laptop. The card
              clips (overflow: hidden keeps content inside its rounded
              corners), so the Төлөв column would simply disappear. Scroll
              this one instead. */}
          <Card className="mb-4 overflow-x-auto">
            {rows.length === 0 ? (
              <p className={cn(MUTED, 'p-(--gutter)')}>Тохирох захиалга алга.</p>
            ) : (
              <OrdersTable rows={rows} />
            )}

            {total > 0 && (
              <Pager page={page} total={total} pageSize={pageSize} />
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

function StatusTabs({ active }: { active: string }) {
  const tabsRef = useRef<HTMLElement>(null)

  return (
    /* Where the tabs run past the edge (a phone, a narrow window), the
       track under them shows there is more and how far along you are. */
    <div className="mb-4 min-w-0">
      {/* Sideways past the edge when they don't fit, with no scrollbar: the
          track under them stands in for it, phones hiding theirs anyway. The
          rule runs on past the last tab to the edge, so the row reads as one
          line with the open tab standing up out of it. */}
      <nav
        className="flex overflow-x-auto [scrollbar-width:none] after:flex-[1_0_var(--gutter)] after:border-b after:border-border after:content-[''] [&::-webkit-scrollbar]:hidden"
        aria-label="Төлөв"
        ref={tabsRef}
      >
        {FILTERS.map((filter) => (
          <Link
            key={filter}
            to="/admin/orders"
            search={(prev) => ({
              ...prev,
              status: filter === 'all' ? undefined : filter,
              page: undefined,
            })}
            className={TAB_CLASS}
            data-active={active === filter}
            aria-current={active === filter ? 'page' : undefined}
          >
            {filter === 'all' ? 'Бүгд' : STATUS_LABEL[filter]}
          </Link>
        ))}
      </nav>
      {/* The tabs draw their own rule; the track is only the thumb's lane. */}
      <ScrollTrack target={tabsRef} className="border-t-0" />
    </div>
  )
}

function OrdersToolbar({
  status,
  dateFrom,
  dateTo,
}: {
  status: string | undefined
  dateFrom: string | undefined
  dateTo: string | undefined
}) {
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  async function handleExport() {
    setExporting(true)
    setExportError(null)
    try {
      const { filename, base64 } = await exportOrders({
        data: { status, dateFrom, dateTo },
      })
      downloadSpreadsheet(filename, base64)
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Экспортод алдаа гарлаа')
    } finally {
      setExporting(false)
    }
  }

  return (
    <>
      {/* Date range and the export button in one row: both are "what set of
          orders am I looking at", so they read as one control group rather
          than two stacked ones. Bottom-aligned, not centred: the date fields
          carry a label above the input, so centring left every control's
          bottom edge at a different height. On a phone the dates share what
          the button leaves, so they shrink instead of wrapping. */}
      <div className="mb-3 flex flex-wrap items-end gap-x-5 gap-y-2 max-sm:flex-nowrap max-sm:gap-2">
        <DateRange dateFrom={dateFrom} dateTo={dateTo} />

        {/* "Excel" alone on a phone, so it fits on the dates' row. */}
        {/* Pushed to the right edge: the only action in a row that is
            otherwise all filters. */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ml-auto max-sm:flex-none"
          disabled={exporting}
          aria-busy={exporting}
          aria-label={exporting ? 'Бэлтгэж байна…' : 'Excel татах'}
          onClick={handleExport}
        >
          <span className="max-sm:hidden">
            {exporting ? 'Бэлтгэж байна…' : 'Excel татах'}
          </span>
          <span className="hidden max-sm:inline">
            {exporting ? 'Excel…' : 'Excel'}
          </span>
        </Button>
      </div>

      {exportError && <Alert className="mb-3">{exportError}</Alert>}
    </>
  )
}

/** Hands the export's bytes to the browser as a file download. */
function downloadSpreadsheet(filename: string, base64: string) {
  assert(filename.endsWith('.xlsx'), 'downloadSpreadsheet: not an .xlsx file')
  const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
  const blob = new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function DateRange({
  dateFrom,
  dateTo,
}: {
  dateFrom: string | undefined
  dateTo: string | undefined
}) {
  const navigate = useNavigate({ from: Route.fullPath })

  /** Any change to the range starts the list over at its first page. */
  function setRange(range: { dateFrom?: string; dateTo?: string }) {
    void navigate({
      search: (prev) => ({ ...prev, ...range, page: undefined }),
    })
  }

  return (
    <div className="mb-0 flex flex-wrap items-end gap-x-5 gap-y-3 max-sm:min-w-0 max-sm:flex-auto max-sm:flex-nowrap max-sm:gap-2">
      <Field className={DATE_FIELD_CLASS}>
        <FieldLabel className="mb-0.5">Эхлэх огноо</FieldLabel>
        <Input
          inputSize="sm"
          className={DATE_INPUT_CLASS}
          type="date"
          value={dateFrom ?? ''}
          max={dateTo}
          onChange={(e) => setRange({ dateFrom: e.target.value || undefined })}
        />
      </Field>

      <Field className={DATE_FIELD_CLASS}>
        <FieldLabel className="mb-0.5">Дуусах огноо</FieldLabel>
        <Input
          inputSize="sm"
          className={DATE_INPUT_CLASS}
          type="date"
          value={dateTo ?? ''}
          min={dateFrom}
          onChange={(e) => setRange({ dateTo: e.target.value || undefined })}
        />
      </Field>

      {(dateFrom || dateTo) && (
        <Button
          type="button"
          variant="link"
          className={LINKISH_CLASS}
          onClick={() => setRange({ dateFrom: undefined, dateTo: undefined })}
        >
          Огноо цэвэрлэх
        </Button>
      )}
    </div>
  )
}

type OrderRow = Awaited<ReturnType<typeof getOrders>>['rows'][number]

function OrdersTable({ rows }: { rows: OrderRow[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Дугаар</TableHead>
          <TableHead>Огноо</TableHead>
          <TableHead>Утас</TableHead>
          <TableHead>Хүргэлт</TableHead>
          <TableHead>Ширхэг</TableHead>
          <TableHead>Дүн</TableHead>
          <TableHead>Төлөв</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((order) => (
          <TableRow key={order.orderNo}>
            <TableCell>
              <Link
                to="/admin/orders/$orderNo"
                params={{ orderNo: order.orderNo }}
              >
                {order.orderNo}
              </Link>
            </TableCell>
            <TableCell className={MUTED}>{formatDate(order.createdAt)}</TableCell>
            <TableCell className={cn(MUTED, NUM)}>{order.phone}</TableCell>
            <TableCell className={cn(MUTED, 'max-w-65 truncate')}>
              {order.address ? formatAddress(order.address) : '—'}
            </TableCell>
            <TableCell className={NUM}>{order.items}</TableCell>
            <TableCell className={NUM}>{formatMnt(order.total)}</TableCell>
            <TableCell>
              <StatusBadge status={order.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function Pager({
  page,
  total,
  pageSize,
}: {
  page: number
  total: number
  pageSize: number
}) {
  const navigate = useNavigate({ from: Route.fullPath })
  assert(pageSize > 0, 'Pager: page size must be positive')
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  function goToPage(target: number) {
    void navigate({ search: (prev) => ({ ...prev, page: target }) })
  }

  return (
    <div className="flex items-center justify-end gap-2.5 border-t border-border px-(--gutter) py-4">
      <span className={MUTED}>
        {page} / {pageCount} ({total})
      </span>
      <button
        type="button"
        className={PAGER_BUTTON_CLASS}
        title="Өмнөх"
        aria-label="Өмнөх"
        disabled={page <= 1}
        onClick={() => goToPage(page - 1)}
      >
        <ChevronLeftIcon />
      </button>
      <button
        type="button"
        className={PAGER_BUTTON_CLASS}
        title="Дараах"
        aria-label="Дараах"
        disabled={page >= pageCount}
        onClick={() => goToPage(page + 1)}
      >
        <ChevronRightIcon />
      </button>
    </div>
  )
}
