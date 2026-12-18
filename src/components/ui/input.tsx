import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '~/lib/utils'

/**
 * A fixed 48px by default, not a min-height plus vertical padding: padding
 * around a line of text came to 51px for text, 50px for select and 53px for
 * date and time, so fields side by side never lined up with each other or
 * with a 48px button next to them. 16px text, or iOS zooms the page on focus.
 */
const inputVariants = cva('w-full min-w-0 border bg-background', {
  variants: {
    variant: {
      default:
        'rounded-md border-input focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring',
      /* Booking flow: square frame, ink border on focus, red when invalid. */
      sharp:
        'rounded-none border-border text-ink outline-none placeholder:text-faint focus:border-ink aria-invalid:border-brand',
      /* Dark band: translucent white frame, solid white on focus, brand-light when invalid. */
      dark:
        'rounded-md border-white/40 bg-transparent text-white caret-white outline-none placeholder:text-white/40 focus-visible:border-white aria-invalid:border-brand-light',
    },
    inputSize: {
      default: 'h-12 px-3 text-lg',
      /* Booking's 46px field height. */
      md: 'h-11.5 px-3.5 text-lg',
      /* Admin toolbar & inline table cells, level with Button size="sm". */
      sm: 'h-9 px-2.5 text-sm',
      /* Invoice line editor compact numeric/name inputs. */
      xs: 'h-8 px-2 text-base',
    },
  },
  defaultVariants: {
    variant: 'default',
    inputSize: 'default',
  },
})

const fieldClass = inputVariants()

function Input({
  className,
  type,
  variant,
  inputSize,
  ...props
}: React.ComponentProps<'input'> & VariantProps<typeof inputVariants>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputVariants({ variant, inputSize }), className)}
      {...props}
    />
  )
}

export { Input, inputVariants, fieldClass }
