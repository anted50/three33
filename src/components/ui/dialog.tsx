import * as React from 'react'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { cn } from '~/lib/utils'

/**
 * A centred modal card over a scrim. Radix supplies the focus trap, Esc, the
 * return of focus to the opener, and the page scroll lock.
 *
 * A click on the scrim does not close it: the admin's dialogs hold forms,
 * and a stray tap beside one should not throw the typing away. Close with
 * the header's × (`DialogClose`), the footer's cancel, or Esc. A caller that
 * is mid-request passes `onEscapeKeyDown={(e) => e.preventDefault()}`.
 *
 *   <Dialog open={open} onOpenChange={setOpen}>
 *     <DialogContent size="sm">
 *       <DialogHeader><DialogTitle>…</DialogTitle></DialogHeader>
 *       <DialogBody>…</DialogBody>
 *       <DialogFooter>…</DialogFooter>
 *     </DialogContent>
 *   </Dialog>
 */
function Dialog(props: React.ComponentProps<typeof DialogPrimitive.Root>) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger(props: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogClose(props: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

/** The scrim, and the box that centres the card in it, 16px from any edge. */
const dialogOverlayClass = 'fixed inset-0 z-50 flex items-center justify-center bg-night/45 p-4'

/* 85vh is measured with a phone's browser bars hidden and runs under them
   while they show; dvh follows them. */
const dialogCardClass = 'flex max-h-[85dvh] w-full flex-col rounded-md bg-background text-foreground outline-none'

const dialogCardSize = {
  /* The picker's width. */
  md: 'max-w-190',
  /* Confirmations: a line or two and two buttons look lost at 760px. */
  sm: 'max-w-105',
} as const

type DialogSize = keyof typeof dialogCardSize

function DialogContent({
  className,
  size = 'md',
  children,
  onPointerDownOutside,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Content> & { size?: DialogSize }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay data-slot="dialog-overlay" className={dialogOverlayClass}>
        <DialogPrimitive.Content
          data-slot="dialog-content"
          data-size={size}
          aria-describedby={undefined}
          className={cn(dialogCardClass, dialogCardSize[size], 'group/dialog', className)}
          onPointerDownOutside={(event) => {
            event.preventDefault()
            onPointerDownOutside?.(event)
          }}
          {...props}
        >
          {children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Overlay>
    </DialogPrimitive.Portal>
  )
}

const dialogBarClass = 'flex flex-none items-center justify-between gap-3 px-(--gutter) py-3.5'

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="dialog-header" className={cn(dialogBarClass, 'border-b border-border', className)} {...props} />
}

function DialogTitle({ className, ...props }: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return <DialogPrimitive.Title data-slot="dialog-title" className={cn('m-0 text-lg', className)} {...props} />
}

/** The × in the header. Text, not an icon, as it always was. */
function DialogCloseButton({ className, children = '×', ...props }: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return (
    <DialogPrimitive.Close
      data-slot="dialog-close-button"
      className={cn('px-2 py-1 text-lg leading-none', className)}
      {...props}
    >
      {children}
    </DialogPrimitive.Close>
  )
}

/**
 * The part that scrolls. `contain`: a wheel at the list's end stops there
 * instead of scrolling the page under the modal.
 */
function DialogBody({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-body"
      className={cn(
        'overflow-y-auto overscroll-contain px-(--gutter) py-3.5 group-data-[size=sm]/dialog:text-ink-soft',
        className,
      )}
      {...props}
    />
  )
}

function DialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(dialogBarClass, 'border-t border-border group-data-[size=sm]/dialog:justify-end', className)}
      {...props}
    />
  )
}

/**
 * For a dialog whose body and footer sit in a <form>. Left a plain block, a
 * form cannot shrink, so a tall one pushed the footer and its submit button
 * past the card's bottom edge with nothing able to scroll to it. As a flex
 * column it hands the card's height to the body, which scrolls.
 */
const dialogFormClass = 'flex min-h-0 flex-col'

export {
  Dialog,
  DialogTrigger,
  DialogClose,
  DialogCloseButton,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogBody,
  DialogFooter,
  dialogOverlayClass,
  dialogCardClass,
  dialogCardSize,
  dialogBarClass,
  dialogFormClass,
}
