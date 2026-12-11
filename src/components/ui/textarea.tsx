import * as React from 'react'
import { type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'
import { inputVariants } from '~/components/ui/input'

/** The input's look; its height comes from `rows`. */
function Textarea({
  className,
  variant,
  ...props
}: React.ComponentProps<'textarea'> & Pick<VariantProps<typeof inputVariants>, 'variant'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(inputVariants({ variant }), 'h-auto p-3', variant === 'sharp' && 'px-3.5', className)}
      {...props}
    />
  )
}

export { Textarea }
