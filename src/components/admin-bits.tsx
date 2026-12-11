import { useEffect, useState, type CSSProperties } from 'react'
import type { OrderStatus } from '~/db/schema'
import { assert } from '~/lib/assert'
import { STATUS_LABEL } from '~/lib/order-status'
import { Badge, badgeVariants } from '~/components/ui/badge'
import type { VariantProps } from 'class-variance-authority'

export { STATUS_LABEL }

/*
 * Class lists the admin pages share (the old .adm__* helpers). Layout and
 * text only; boxes are the primitives in components/ui.
 */

/** A page's title row: the h1 (and what sits beside it) over the content. */
export const PAGE_HEAD = 'mb-5 flex flex-wrap items-start justify-between gap-4'

/** The page's h1, in the head. */
export const PAGE_TITLE = 'text-3xl'

/** Secondary text: dates, SKUs, the second line of a cell. */
export const MUTED = 'text-sm text-muted-foreground'

/** Figures in a column, so digits line up. */
export const NUM = 'tabular-nums'

/** A short value that reads wrong split, like "Өнөөдөр 14:30". */
export const NOWRAP = 'whitespace-nowrap tabular-nums'

/** A small caps caption over a figure or a panel's contents. */
export const STAT_LABEL = 'mb-2.5 text-2xs tracking-wider text-muted-foreground uppercase'

/**
 * Columns of cards: one on a phone, 3fr 2fr from 1000px. Page-specific
 * ratios override the xl template.
 */
export const COLS = 'grid grid-cols-[1fr] gap-4 xl:grid-cols-[3fr_2fr] xl:items-start'

/** Visual weight follows what needs attention, not the enum order. */
const TONE: Record<OrderStatus, NonNullable<VariantProps<typeof badgeVariants>['tone']>> = {
  pending_payment: 'wait',
  paid: 'done',
  processing: 'ok',
  shipped: 'ok',
  delivered: 'blue',
  cancelled: 'dead',
  expired: 'dead',
  refunded: 'warn',
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge tone={TONE[status]}>{STATUS_LABEL[status]}</Badge>
  )
}

/** How long a copy button shows its outcome before reading as a button again. */
const COPY_OUTCOME_MS = 1600

type CopyOutcome = 'idle' | 'copied' | 'failed'

/**
 * A button that copies `text` to the clipboard. It only says "copied" once
 * the write has gone through: the clipboard is missing on an insecure origin
 * and can be refused, and a button that claims success anyway sends an admin
 * off to paste something that is not there.
 */
export function CopyButton({
  text,
  label,
  className,
  style,
}: {
  text: string
  label: string
  className: string
  style?: CSSProperties
}) {
  const [outcome, setOutcome] = useState<CopyOutcome>('idle')

  useEffect(() => {
    if (outcome === 'idle') return
    const timer = window.setTimeout(() => setOutcome('idle'), COPY_OUTCOME_MS)
    return () => window.clearTimeout(timer)
  }, [outcome])

  async function copy() {
    assert(text.length > 0, 'CopyButton: nothing to copy')
    if (!navigator.clipboard?.writeText) {
      setOutcome('failed')
      return
    }
    try {
      await navigator.clipboard.writeText(text)
      setOutcome('copied')
    } catch (error) {
      console.error('Clipboard write failed:', error)
      setOutcome('failed')
    }
  }

  return (
    <button type="button" className={className} style={style} onClick={copy}>
      {copyButtonText(outcome, label)}
    </button>
  )
}

function copyButtonText(outcome: CopyOutcome, label: string): string {
  if (outcome === 'copied') return '✓ Хуулсан'
  if (outcome === 'failed') return 'Хуулж чадсангүй'
  return label
}
