import * as React from 'react'
import { cn } from '~/lib/utils'

/**
 * The admin's tables. Below `md` a table becomes a sideways scroller with
 * cells that do not wrap, unless it is `fit`: a table that fits a phone once
 * its `wide` columns are gone stays a real table, full width with wrapping
 * cells.
 *
 * `wide` on a head or cell: a column a phone can do without (a date, a SKU,
 * a status the row's link leads to anyway), dropped below `md` so the rest
 * fit the card instead of scrolling sideways out of sight.
 *
 * In a `fit` table on a phone the gutter stays at the card's edges only;
 * between columns 12px, or the three that remain overflow a phone. The last
 * visible cell is the one with no visible cell after it, since a hidden
 * column may come last.
 *
 * `stackBelow`: a table of inputs (categories, services, a product's
 * variants). Scrolled sideways, a row could not be edited without panning
 * back and forth, so below the breakpoint each row is a small form instead:
 * two columns, every cell captioned by its `label`, `full` cells across the
 * row. The head is hidden; the captions say what it said. `md` for a table
 * that fits a tablet; `2xl` for one too wide to edit beside the sidebar on
 * a laptop (services' seven inputs).
 *
 * As a table, 8px between columns and the gutter only at the card's edges:
 * 48px of padding around every input left a sort-order box 30px wide.
 *
 * Only the table names a breakpoint. A cell always carries its caption and
 * span in a stacked table; the table switches the caption off (and a span
 * means nothing outside a grid) from the breakpoint up.
 */
const tableLayout = {
  scroll: 'block overflow-x-auto whitespace-nowrap md:table md:whitespace-normal',
  fit: 'table max-md:[&_:is(th,td)]:px-3 max-md:[&_:is(th,td):first-child]:pl-(--gutter) max-md:[&_:is(th,td):not([data-wide]):not(:has(~:not([data-wide])))]:pr-(--gutter)',
  'stack-md':
    'group/table max-md:block max-md:[&_thead]:hidden max-md:[&_tbody]:block max-md:[&_tr]:grid max-md:[&_tr]:grid-cols-2 max-md:[&_tr]:gap-x-3 max-md:[&_tr]:gap-y-3 max-md:[&_tr]:border-b max-md:[&_tr]:border-line-soft max-md:[&_tr]:px-(--gutter) max-md:[&_tr]:py-4 max-md:[&_tr:last-child]:border-b-0 max-md:[&_td]:block max-md:[&_td]:min-w-0 max-md:[&_td]:border-0 max-md:[&_td]:p-0 md:[&_td]:before:content-none md:[&_:is(th,td)]:px-2 md:[&_:is(th,td):first-child]:pl-(--gutter) md:[&_:is(th,td):last-child]:pr-(--gutter)',
  'stack-2xl':
    'group/table max-2xl:block max-2xl:[&_thead]:hidden max-2xl:[&_tbody]:block max-2xl:[&_tr]:grid max-2xl:[&_tr]:grid-cols-2 max-2xl:[&_tr]:gap-x-3 max-2xl:[&_tr]:gap-y-3 max-2xl:[&_tr]:border-b max-2xl:[&_tr]:border-line-soft max-2xl:[&_tr]:px-(--gutter) max-2xl:[&_tr]:py-4 max-2xl:[&_tr:last-child]:border-b-0 max-2xl:[&_td]:block max-2xl:[&_td]:min-w-0 max-2xl:[&_td]:border-0 max-2xl:[&_td]:p-0 2xl:[&_td]:before:content-none 2xl:[&_:is(th,td)]:px-2 2xl:[&_:is(th,td):first-child]:pl-(--gutter) 2xl:[&_:is(th,td):last-child]:pr-(--gutter)',
} as const

type TableLayout = keyof typeof tableLayout

function Table({
  className,
  fit = false,
  stackBelow,
  ...props
}: React.ComponentProps<'table'> & { fit?: boolean; stackBelow?: 'md' | '2xl' }) {
  // One layout per table: they rewrite the same cells and cannot mix.
  if (fit && stackBelow) throw new Error('Table: `fit` and `stackBelow` are exclusive')
  const layout: TableLayout = stackBelow ? `stack-${stackBelow}` : fit ? 'fit' : 'scroll'
  return (
    <table
      data-slot="table"
      data-layout={layout}
      className={cn('w-full border-collapse text-base', tableLayout[layout], className)}
      {...props}
    />
  )
}

function TableHeader(props: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" {...props} />
}

function TableBody({ className, ...props }: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" className={cn('[&_tr:last-child>td]:border-b-0', className)} {...props} />
}

function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr data-slot="table-row" className={cn('in-[tbody]:hover:bg-surface-2', className)} {...props} />
}

function TableHead({ className, wide = false, ...props }: React.ComponentProps<'th'> & { wide?: boolean }) {
  return (
    <th
      data-slot="table-head"
      data-wide={wide || undefined}
      className={cn(
        wide && 'max-md:hidden',
        'border-b border-border bg-surface-2 px-(--gutter) py-2.5 text-left text-2xs font-medium tracking-wider text-muted-foreground uppercase',
        className,
      )}
      {...props}
    />
  )
}

/**
 * Links in a cell are the row's name: bold ink, red on hover.
 *
 * In a `stack` table: `label` is the caption over the cell on a phone, and
 * `full` (or any colSpan) takes the row's whole width instead of half.
 */
function TableCell({
  className,
  wide = false,
  label,
  full = false,
  ...props
}: React.ComponentProps<'td'> & { wide?: boolean; label?: string; full?: boolean }) {
  const spansRow = full || (props.colSpan ?? 1) > 1
  return (
    <td
      data-slot="table-cell"
      data-wide={wide || undefined}
      data-label={label}
      className={cn(
        wide && 'max-md:hidden',
        spansRow && 'col-span-full',
        label &&
          'before:mb-1.5 before:block before:text-2xs before:font-medium before:tracking-wider before:text-muted-foreground before:uppercase before:content-[attr(data-label)]',
        'border-b border-line-soft px-(--gutter) py-3 align-middle [&_a]:font-semibold [&_a]:text-foreground [&_a:hover]:text-brand',
        className,
      )}
      {...props}
    />
  )
}

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell }
