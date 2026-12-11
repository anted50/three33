import * as React from 'react'
import { cn } from '~/lib/utils'
import { fieldClass } from '~/components/ui/input'

/** The input's look; its height comes from `rows`. */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(fieldClass, 'h-auto p-3', className)} {...props} />
}

export { Textarea }
