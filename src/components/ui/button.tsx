import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { Slot } from 'radix-ui'
import { cn } from '~/lib/utils'

/**
 * The site's buttons. Black, not the accent red: the red is for state (active
 * filters, focus rings, the sold-out flag), and a red badge beside a red
 * button makes neither read as the primary thing to do. `brand` is the one
 * red action, paying.
 *
 * Focus is the global accent outline from app.css's base layer.
 */
const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 rounded-md border-0 font-semibold tracking-wide transition-colors disabled:cursor-not-allowed [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:not-disabled:bg-ink-hover disabled:bg-line-strong',
        /* White, so it needs its own hover: the default's near-black fill
           reads as a dark smudge on a white button, not a hover state. */
        outline:
          'border border-border bg-background text-foreground hover:not-disabled:bg-surface disabled:bg-line-strong',
        'outline-destructive':
          'border border-danger-line bg-background text-destructive hover:not-disabled:bg-danger-tint disabled:bg-line-strong',
        destructive: 'bg-destructive text-white hover:not-disabled:bg-danger-dark disabled:bg-line-strong',
        brand: 'bg-brand text-white hover:not-disabled:bg-brand-dark disabled:bg-line-strong',
        light: 'bg-white text-foreground hover:not-disabled:bg-border',
        /* The quiet action on a dark band, beside `light`: `outline` is white,
           so there it would compete with the primary instead of standing back. */
        dark: 'border border-ink-line bg-ink-surface text-white hover:not-disabled:bg-ink-line',
        link: 'h-auto min-h-0 w-auto rounded-none bg-transparent p-0 font-normal tracking-normal underline',
      },
      size: {
        /* A fixed 48px touch target, full width: the shape of every primary
           action on a phone. */
        default: 'min-h-12 w-full px-5 text-md',
        /* The admin's compact control height, shared by inputs in a table row. */
        sm: 'min-h-9 w-auto px-3.5 text-sm',
        /* The booking flow's full-width bar: 52px, uppercase, wide-tracked.
           Inside a compact desktop summary card it steps down to 46px / 12px. */
        bar: 'flex h-13 w-full gap-2.5 rounded-none border px-5 text-sm tracking-caps uppercase focus-visible:outline-offset-3 disabled:cursor-default in-data-[density=compact]:h-11.5 in-data-[density=compact]:text-xs',
        /* The link page's rows: an icon, a label that may have a second line,
           and a glyph at the far end. 64px, so a row with two lines and a row
           with one are the same height. */
        tile: 'min-h-16 w-full justify-start gap-4 px-5 text-left text-md 2xl:min-h-18',
        icon: 'size-9 p-0',
      },
    },
    compoundVariants: [
      /* Link buttons should never inherit the 48px full-width box from size="default". */
      { variant: 'link', className: 'h-auto min-h-0 w-auto rounded-none p-0' },
      { size: 'bar', variant: 'default', className: 'border-ink disabled:border-line-strong disabled:text-white' },
      { size: 'bar', variant: 'brand', className: 'border-brand disabled:border-line-strong disabled:text-white' },
      {
        size: 'bar',
        variant: 'light',
        className: 'border-ink hover:not-disabled:bg-surface disabled:border-border disabled:bg-white disabled:text-faint',
      },
    ],
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

function Button({
  className,
  variant = 'default',
  size = 'default',
  asChild = false,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : 'button'

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
