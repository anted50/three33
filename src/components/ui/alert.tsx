import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

/**
 * A boxed message. `destructive` is a form's error; `brand` is a notice that
 * has to be seen above what the customer came to look at (the unpaid
 * invoice over the cart). Spacing around it is the caller's.
 */
const alertVariants = cva('rounded-md border text-sm', {
  variants: {
    variant: {
      destructive: 'border-danger-line bg-danger-tint px-(--gutter) py-3 text-danger',
      brand: 'rounded-xl border-brand bg-brand-tint p-3.5 text-base text-foreground',
    },
  },
  defaultVariants: {
    variant: 'destructive',
  },
})

function Alert({ className, variant, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role="alert" className={cn(alertVariants({ variant }), className)} {...props} />
}

export { Alert, alertVariants }
