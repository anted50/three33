import * as React from 'react'
import { cn } from '~/lib/utils'

/**
 * A fixed 48px, not a min-height plus vertical padding: padding around a
 * line of text came to 51px for text, 50px for select and 53px for date and
 * time, so fields side by side never lined up with each other or with a 48px
 * button next to them. 16px text, or iOS zooms the page on focus.
 */
const fieldClass =
  'h-12 w-full min-w-0 rounded-md border border-input bg-background px-3 text-lg focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-ring'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  return <input type={type} data-slot="input" className={cn(fieldClass, className)} {...props} />
}

export { Input, fieldClass }
