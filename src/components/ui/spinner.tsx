import * as React from 'react'
import { cn } from '~/lib/utils'

/** A 14px ring that turns while something loads. Still for reduced motion. */
function Spinner({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      role="status"
      aria-label="Ачаалж байна"
      data-slot="spinner"
      className={cn(
        'inline-block size-3.5 animate-spin rounded-full border-2 border-border border-t-foreground motion-reduce:animate-none',
        className,
      )}
      {...props}
    />
  )
}

export { Spinner }
