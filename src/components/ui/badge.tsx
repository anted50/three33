import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

/** A status pill. Its tone follows what needs attention, not an enum's order. */
const badgeVariants = cva(
  'inline-block rounded-md border border-border px-2 py-1 text-2xs font-semibold tracking-wide whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: '',
        wait: 'border-warn-line bg-warn-tint text-warn',
        ok: 'border-brand-line bg-brand-tint text-brand-dark',
        done: 'border-ok-line bg-ok-tint text-ok-dark',
        blue: 'border-info-line bg-info-tint text-info',
        dead: 'bg-surface text-muted-foreground',
        warn: 'border-danger-line bg-danger-tint text-danger-dark',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  },
)

function Badge({
  className,
  tone,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span data-slot="badge" data-tone={tone} className={cn(badgeVariants({ tone }), className)} {...props} />
}

export { Badge, badgeVariants }
