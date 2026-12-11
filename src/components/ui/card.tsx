import * as React from 'react'
import { cn } from '~/lib/utils'

/** A bordered white panel. Spacing between cards is the caller's (`mb-4`). */
function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('overflow-hidden rounded-lg border border-border bg-card text-card-foreground', className)}
      {...props}
    />
  )
}

/**
 * Title on the left, a link or action on the right, ruled off from the body.
 * `flush` drops the side padding, for a card whose container already has it
 * (the product forms), so the heading lines up with the fields around it.
 */
function CardHeader({ className, flush = false, ...props }: React.ComponentProps<'div'> & { flush?: boolean }) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        'flex items-baseline justify-between gap-3 border-b border-border py-4',
        flush ? 'px-0' : 'px-(--gutter)',
        className,
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 data-slot="card-title" className={cn('text-md', className)} {...props} />
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card-content" className={cn('px-(--gutter) py-4', className)} {...props} />
}

export { Card, CardHeader, CardTitle, CardContent }
