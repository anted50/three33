import * as React from 'react'
import { ChevronRight } from 'lucide-react'
import { cn } from '~/lib/utils'

/** The trail over a page. Phones get one line in smaller type. */
function Breadcrumb({ className, ...props }: React.ComponentProps<'nav'>) {
  return (
    <nav
      aria-label="Breadcrumb"
      data-slot="breadcrumb"
      className={cn('text-base text-muted-foreground max-sm:text-xs', className)}
      {...props}
    />
  )
}

function BreadcrumbList({ className, ...props }: React.ComponentProps<'ol'>) {
  return (
    <ol
      data-slot="breadcrumb-list"
      className={cn('flex flex-wrap items-center gap-1.5 max-sm:flex-nowrap max-sm:gap-1', className)}
      {...props}
    />
  )
}

function BreadcrumbItem({ className, ...props }: React.ComponentProps<'li'>) {
  return <li data-slot="breadcrumb-item" className={cn('max-sm:shrink-0', className)} {...props} />
}

function BreadcrumbLink({ className, ...props }: React.ComponentProps<'a'>) {
  return <a data-slot="breadcrumb-link" className={cn('transition-colors hover:text-foreground', className)} {...props} />
}

/** Where you are: red, cut with an ellipsis on a phone when it is long. */
function BreadcrumbPage({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="breadcrumb-page"
      aria-current="page"
      className={cn('font-medium text-brand max-sm:block max-sm:truncate', className)}
      {...props}
    />
  )
}

function BreadcrumbSeparator({ className, children, ...props }: React.ComponentProps<'li'>) {
  return (
    <li
      data-slot="breadcrumb-separator"
      role="presentation"
      aria-hidden="true"
      className={cn('flex text-faint max-sm:shrink-0', className)}
      {...props}
    >
      {children ?? <ChevronRight className="size-3.5 max-sm:size-3" strokeWidth={2} />}
    </li>
  )
}

/** The "…" that stands in for folded steps. */
function BreadcrumbEllipsis({ className, ...props }: React.ComponentProps<'li'>) {
  return (
    <li data-slot="breadcrumb-ellipsis" aria-hidden="true" className={cn('flex shrink-0', className)} {...props}>
      …
    </li>
  )
}

export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
}
