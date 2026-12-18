import { assert } from '~/lib/assert'

/**
 * The admin's refresh control, the parts that need no React: which intervals
 * there are, how one is kept per device, when the next refresh is due, and
 * when a refresh would get in the admin's way. The control itself is
 * components/admin-refresh.tsx.
 */

/** Seconds between automatic refreshes; 0 = only when asked. */
export const REFRESH_INTERVALS = [0, 60, 120, 180, 300] as const
export type RefreshInterval = (typeof REFRESH_INTERVALS)[number]

/**
 * A minute: the shop's PWA sits open all day, and a booking that waits more
 * than a minute to show is the staleness this control exists to end.
 */
export const REFRESH_INTERVAL_DEFAULT: RefreshInterval = 60

/** Where this device's choice is kept. */
export const REFRESH_STORAGE_KEY = 'adm-refresh'

/** How soon to look again when a due refresh had to wait (mid-edit, offline). */
export const REFRESH_RETRY_MS = 5_000

/** A stored value as an interval: anything unknown is the default. */
export function parseRefreshInterval(raw: string | null): RefreshInterval {
  // Number('') is 0, which would read a blank value as off.
  if (raw === null || raw.trim() === '') return REFRESH_INTERVAL_DEFAULT
  const seconds = Number(raw)
  return REFRESH_INTERVALS.find((interval) => interval === seconds) ?? REFRESH_INTERVAL_DEFAULT
}

/** The picker's words: "Гараар" (by hand) for off, else "2 мин тутам". */
export function refreshIntervalLabel(interval: RefreshInterval): string {
  if (interval === 0) return 'Гараар'
  assert(interval % 60 === 0, `refreshIntervalLabel: not whole minutes: ${interval}`)
  return `${interval / 60} мин тутам`
}

/** Milliseconds until the next automatic refresh: 0 when it is already due. */
export function refreshDelay(interval: RefreshInterval, lastRefreshedAt: number, now: number): number {
  assert(interval > 0, 'refreshDelay: auto-refresh is off')
  return Math.max(0, lastRefreshedAt + interval * 1000 - now)
}

/** Input types that only fire an action: focus on one is not typing. */
const NOT_TYPED = new Set(['button', 'submit', 'reset', 'checkbox', 'radio', 'range', 'color', 'file', 'image'])

/** What `isMidEdit` reads of the document; a fake in tests. */
export type EditProbe = {
  activeElement: { tagName: string; type?: string; isContentEditable?: boolean; closest(selector: string): unknown } | null
  querySelector(selector: string): unknown
}

/** Marks the control's own elements: choosing an interval is not editing. */
export const REFRESH_CONTROL_ATTR = 'data-adm-refresh'

/**
 * Whether an automatic refresh should wait: a dialog is open, or the admin is
 * in a text field. A refresh keeps what was typed (components stay mounted),
 * but a dialog's lists moving under the cursor, or a table re-sorting while
 * a price is half typed, is the kind of surprise this avoids. Asked-for
 * refreshes ignore it.
 */
export function isMidEdit(doc: EditProbe): boolean {
  // Radix renders these only while open.
  if (doc.querySelector('[role="dialog"], [role="alertdialog"]')) return true
  const el = doc.activeElement
  if (!el) return false
  if (el.closest(`[${REFRESH_CONTROL_ATTR}]`)) return false
  if (el.isContentEditable) return true
  const tag = el.tagName.toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  if (tag === 'input') return !NOT_TYPED.has((el.type ?? 'text').toLowerCase())
  return false
}

/** What the new-booking check reads of an appointment. */
export type SeenAppointment = { bookingNo: string; source: 'online' | 'admin'; status: string }

/**
 * Customer bookings in `next` whose number `seen` did not have: what earns
 * the bookings page's "Шинэ захиалга". By booking number, so one booking of
 * several slots is one, and a slot of a booking already on screen that moves
 * into the range is not news. The admin's own entries and cancellations are
 * not news either.
 */
export function newOnlineBookings(seen: ReadonlySet<string>, next: readonly SeenAppointment[]): string[] {
  const bookingNos = new Set<string>()
  for (const a of next) {
    if (seen.has(a.bookingNo) || a.source !== 'online' || a.status === 'cancelled') continue
    bookingNos.add(a.bookingNo)
  }
  return [...bookingNos]
}
