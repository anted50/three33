import * as React from 'react'
import { cn } from '~/lib/utils'

/**
 * A labelled form control: `<Field>` is the <label>, so a tap anywhere on it
 * focuses the control, with the caption over it and an optional hint under.
 *
 *   <Field>
 *     <FieldLabel>Утас</FieldLabel>
 *     <Input … />
 *     <FieldDescription>8 оронтой</FieldDescription>
 *   </Field>
 */
/* min-w-0: as a grid or flex item a field would otherwise refuse to be
   narrower than its control, and a date input's built-in width pushes the
   whole form past a phone's edge. */
function Field({ className, ...props }: React.ComponentProps<'label'>) {
  return <label data-slot="field" className={cn('mb-4 block min-w-0', className)} {...props} />
}

function FieldLabel({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="field-label" className={cn('mb-1.5 block text-sm', className)} {...props} />
}

function FieldDescription({ className, ...props }: React.ComponentProps<'small'>) {
  return (
    <small
      data-slot="field-description"
      className={cn('mt-1 block text-xs text-muted-foreground', className)}
      {...props}
    />
  )
}

function FieldError({ className, ...props }: React.ComponentProps<'span'>) {
  return <span data-slot="field-error" className={cn('block text-xs text-brand', className)} {...props} />
}

export { Field, FieldLabel, FieldDescription, FieldError }
