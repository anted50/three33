import { useEffect, useRef, useState } from 'react'
import { SHOP } from '~/lib/booking/shop'
import { cn } from '~/lib/utils'

/** How long the "Хуулсан" confirmation stays up. */
const COPIED_MS = 2000

/**
 * Copies the shop's number to the clipboard on tap instead of dialling it: a
 * tel: link drops desktop visitors into FaceTime or Skype, and on a phone it
 * starts a call the visitor may not have meant to make yet. They paste it
 * into their dialler when they are ready.
 *
 * Where the clipboard API is missing or refused (an insecure origin, an old
 * browser, a webview), the tap selects the visible number instead, so copying
 * it is one more step rather than a dead end. Attach `numberRef` to the
 * element that shows the number.
 */
export function usePhoneCopy() {
  const [copied, setCopied] = useState(false)
  const numberRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), COPIED_MS)
    return () => window.clearTimeout(timer)
  }, [copied])

  const selectNumber = () => {
    const node = numberRef.current
    const selection = window.getSelection()
    if (!node || !selection) return
    const range = document.createRange()
    range.selectNodeContents(node)
    selection.removeAllRanges()
    selection.addRange(range)
  }

  const copy = async () => {
    if (!navigator.clipboard?.writeText) {
      selectNumber()
      return
    }
    try {
      await navigator.clipboard.writeText(SHOP.phoneCopy)
      setCopied(true)
    } catch {
      selectNumber()
    }
  }

  return { copied, copy, numberRef }
}

/** Two overlapping sheets. Stroked in currentColor, like the header icons. */
export function CopyIcon({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn('block shrink-0 text-muted-foreground', className)} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="8" y="8" width="12" height="12" rx="1" stroke="currentColor" strokeWidth="2" />
      <path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" stroke="currentColor" strokeWidth="2" />
    </svg>
  )
}

/**
 * The tick that replaces CopyIcon once a copy has gone through. It mounts
 * fresh each time, so its animation (a pop, and the stroke drawing itself)
 * plays on every successful copy.
 */
export function CopiedIcon({ size = 14, className }: { size?: number; className?: string }) {
  return (
    <svg className={cn('block shrink-0 text-ok animate-copy-pop motion-reduce:animate-none', className)} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        className="animate-copy-draw motion-reduce:animate-none"
        d="M4 12.5l5 5L20 6.5"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="square"
        pathLength="1"
        strokeDasharray="1"
        strokeDashoffset="0"
      />
    </svg>
  )
}

/**
 * Set like inline code: a bordered, tinted chip in the mono face, with the
 * copy icon after the number. It is the same box before and after a copy;
 * only the icon swaps and the border goes green.
 *
 * The size is em-relative (0.95em) because the chip sits in running text of
 * different sizes: the footer's 13px, the booking pages' copy.
 */
const CHIP =
  'inline-flex cursor-copy items-center gap-2 rounded-sm border border-border bg-surface px-2 py-0.5 align-baseline font-sans text-[0.95em] leading-normal text-ink tabular-nums transition-colors hover:border-line-strong hover:bg-line-soft data-[copied=true]:border-ok'

/**
 * The number inline in running text, set as a small code-style chip with a
 * copy icon; the icon turns into an animated tick once the copy goes through.
 * The "Хуулсан" status is for screen readers — sighted visitors get the tick.
 */
export function PhoneCopy({
  display = SHOP.phone,
  className,
}: {
  display?: string
  className?: string
}) {
  const { copied, copy, numberRef } = usePhoneCopy()

  return (
    <>
      <button
        type="button"
        className={cn(CHIP, className)}
        data-copied={copied}
        onClick={copy}
        aria-label={`${display}, дугаар хуулах`}
      >
        <span ref={numberRef}>{display}</span>
        {copied ? <CopiedIcon /> : <CopyIcon />}
      </button>
      <span className="sr-only" role="status">
        {copied ? 'Хуулсан' : ''}
      </span>
    </>
  )
}
