import * as React from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cn } from '~/lib/utils'

/**
 * A panel that slides in from the right over a scrim: the cart. Radix
 * supplies the focus trap, Esc, focus return and the page scroll lock; a
 * click on the scrim closes it.
 *
 *   <Sheet open={open} onOpenChange={setOpen}>
 *     <SheetContent aria-label="Сагс">
 *       <SheetHeader><SheetTitle>…</SheetTitle><SheetClose>…</SheetClose></SheetHeader>
 *       …body, foot…
 *     </SheetContent>
 *   </Sheet>
 */
function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
  return <SheetPrimitive.Root data-slot="sheet" {...props} />
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetContent({ className, children, ...props }: React.ComponentProps<typeof SheetPrimitive.Content>) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className="fixed inset-0 z-60 animate-fade-in bg-black/45 motion-reduce:animate-none"
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        aria-describedby={undefined}
        className={cn(
          'fixed inset-y-0 right-0 z-60 flex max-h-dvh w-full max-w-105 animate-drawer-in flex-col border-l border-border bg-background outline-none motion-reduce:animate-none',
          className,
        )}
        {...props}
      >
        {children}
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}

/**
 * Exactly the site header's height, bar plus rule, so its bottom rule lines
 * up with the page header's rule behind the scrim.
 */
function SheetHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sheet-header"
      className={cn(
        'flex h-[calc(var(--header-bar)+1px)] flex-none items-center justify-between gap-3 border-b border-border px-(--gutter)',
        className,
      )}
      {...props}
    />
  )
}

function SheetTitle({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) {
  return <SheetPrimitive.Title data-slot="sheet-title" className={cn('text-lg', className)} {...props} />
}

export { Sheet, SheetTrigger, SheetClose, SheetContent, SheetHeader, SheetTitle }
