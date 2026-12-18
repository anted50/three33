import * as React from 'react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cn } from '~/lib/utils'

/**
 * A panel that slides in from the side over a scrim: the cart from the
 * right, the site menu from the left (`side="left"`). Radix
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

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
  return <SheetPrimitive.Close data-slot="sheet-close" {...props} />
}

function SheetTrigger(props: React.ComponentProps<typeof SheetPrimitive.Trigger>) {
  return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
}

/**
 * Which edge the panel is pinned to and slides in from. The left one, the
 * site menu, has no edge rule: its photo runs edge to edge, and a hairline
 * down its side read as the photo being cut off. The scrim parts it from
 * the page. It also slides back out and its scrim fades on closing (Radix
 * holds it in the page until the animation ends); the cart still closes at
 * once.
 */
const SHEET_SIDE = {
  right: { content: 'right-0 animate-drawer-in border-l', overlay: '' },
  left: {
    content:
      'left-0 animate-drawer-in-left data-[state=closed]:animate-drawer-out-left motion-reduce:data-[state=closed]:animate-none',
    overlay: 'data-[state=closed]:animate-fade-out motion-reduce:data-[state=closed]:animate-none',
  },
} as const

function SheetContent({
  className,
  children,
  side = 'right',
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & { side?: keyof typeof SHEET_SIDE }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay
        data-slot="sheet-overlay"
        className={cn('fixed inset-0 z-45 animate-fade-in bg-night/45 motion-reduce:animate-none', SHEET_SIDE[side].overlay)}
      />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        aria-describedby={undefined}
        className={cn(
          'fixed inset-y-0 z-45 flex max-h-dvh w-full max-w-105 flex-col border-border bg-background outline-none motion-reduce:animate-none',
          SHEET_SIDE[side].content,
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

export { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger }
