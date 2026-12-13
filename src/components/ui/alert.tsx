import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

/**
 * A boxed message. `destructive` is a form's error; `brand` is a notice that
 * has to be seen above what the customer came to look at (the unpaid invoice
 * over the cart); `brand-sharp` and `neutral` are the booking flow's inline
 * notices. Spacing around it is the caller's.
 */
const alertVariants = cva('border', {
  variants: {
    variant: {
      destructive: 'rounded-md border-danger-line bg-danger-tint px-(--gutter) py-3 text-sm text-destructive',
      brand: 'rounded-xl border-brand bg-brand-tint p-3.5 text-base text-foreground',
      'brand-sharp':
        'flex gap-2.5 rounded-none border-brand-line bg-brand-tint px-4 py-3.5 text-xs leading-normal text-destructive [&_svg]:mt-px [&_svg]:shrink-0',
      neutral:
        'flex gap-2.5 rounded-none border-transparent bg-surface px-4 py-3.5 text-xs leading-normal text-ink-soft [&_b]:text-ink [&_svg]:mt-px [&_svg]:shrink-0',
    },
  },
  defaultVariants: {
    variant: 'destructive',
  },
})

function Alert({ className, variant, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
}

export { Alert }
