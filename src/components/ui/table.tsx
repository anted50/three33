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
 */
function Table({ className, fit = false, ...props }: React.ComponentProps<'table'> & { fit?: boolean }) {
  return (
    <table
      data-slot="table"
      className={cn(
        'w-full border-collapse text-base',
        fit
          ? 'table max-md:[&_:is(th,td)]:px-3 max-md:[&_:is(th,td):first-child]:pl-(--gutter) max-md:[&_:is(th,td):not([data-wide]):not(:has(~:not([data-wide])))]:pr-(--gutter)'
          : 'block overflow-x-auto whitespace-nowrap md:table md:whitespace-normal',
        className,
      )}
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

/** Links in a cell are the row's name: bold ink, red on hover. */
function TableCell({ className, wide = false, ...props }: React.ComponentProps<'td'> & { wide?: boolean }) {
  return (
    <td
      data-slot="table-cell"
      data-wide={wide || undefined}
      className={cn(
        wide && 'max-md:hidden',
        'border-b border-line-soft px-(--gutter) py-3 align-middle [&_a]:font-semibold [&_a]:text-foreground [&_a:hover]:text-brand',
        className,
      )}
      {...props}
    />
  )
}

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell }
