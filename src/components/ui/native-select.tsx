import * as React from 'react'
import { cn } from '~/lib/utils'
import { fieldClass } from '~/components/ui/input'

/**
 * A real <select> with the input's look. Native on purpose: a phone shows
 * its own picker, which is easier to use than any drawn dropdown.
 */
function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="native-select" className={cn(fieldClass, className)} {...props} />
}

export { NativeSelect }
