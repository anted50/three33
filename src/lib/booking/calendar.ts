import { assert } from '~/lib/assert'
import { addDays, isoWeekday, localDateOf } from '~/lib/server/booking/time'
import type { IsoDate } from '~/lib/server/booking/time'

/**
 * How the booking pages say dates and times — always Ulaanbaatar time, never
 * the browser's. Built from the same fixed-offset maths as the server
 * (booking/time.ts, pure, safe to import here), so a slot the API calls
 * "2026-10-29T06:30:00Z" reads 14:30 on every device.
 */

export type { IsoDate }
export { addDays, isoWeekday, localDateOf }

const WEEKDAY = ['Даваа', 'Мягмар', 'Лхагва', 'Пүрэв', 'Баасан', 'Бямба', 'Ням']
const WEEKDAY_SHORT = ['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня']
/** A helper for readers without Mongolian, shown in brackets after the Mongolian name. */
const WEEKDAY_ENGLISH = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Today in Ulaanbaatar. */
export function todayUb(now = new Date()): IsoDate {
  return localDateOf(now)
}

/** "14:30" — the wall-clock time of an instant in Ulaanbaatar. */
export function slotTime(instant: string | Date): string {
  const ub = new Date(new Date(instant).getTime() + 8 * 60 * 60 * 1000)
  return ub.toISOString().slice(11, 16)
}

/** Evening slots get the moon icon instead of the sun. */
export function isEvening(instant: string | Date): boolean {
  return Number(slotTime(instant).slice(0, 2)) >= 18
}

export function weekdayShort(date: IsoDate): string {
  return WEEKDAY_SHORT[isoWeekday(date) - 1] ?? ''
}

export function dayOfMonth(date: IsoDate): number {
  return Number(date.slice(8, 10))
}

/** "10-р сар" */
export function monthLabel(date: IsoDate): string {
  return `${Number(date.slice(5, 7))}-р сар`
}

/** "2026 оны 10-р сар" — the month calendar's heading. */
export function monthTitle(month: string): string {
  return `${month.slice(0, 4)} оны ${Number(month.slice(5, 7))}-р сар`
}

/** "Пүрэв, 10-р сарын 29" */
export function dayTitle(date: IsoDate): string {
  return `${WEEKDAY[isoWeekday(date) - 1]}, ${Number(date.slice(5, 7))}-р сарын ${dayOfMonth(date)}`
}

/** "Мягмар" */
export function weekdayLong(date: IsoDate): string {
  return WEEKDAY[isoWeekday(date) - 1] ?? ''
}

/** "Tuesday" */
export function weekdayEnglish(date: IsoDate): string {
  return WEEKDAY_ENGLISH[isoWeekday(date) - 1] ?? ''
}

/** "10.27 Мягмар" — the V1 designs' short date. */
export function shortDay(date: IsoDate): string {
  return `${date.slice(5, 7)}.${date.slice(8, 10)} ${weekdayLong(date)}`
}

/** "2026.10.24 Бямба" — the phone's city strip. */
export function longDay(date: IsoDate): string {
  return `${date.slice(0, 4)}.${date.slice(5, 7)}.${date.slice(8, 10)} ${weekdayLong(date)}`
}

/** "2026 · 10-р сар" — the phone's day-row heading. */
export function monthShort(date: IsoDate): string {
  return `${date.slice(0, 4)} · ${Number(date.slice(5, 7))}-р сар`
}

export type DayPart = 'morning' | 'day' | 'evening'

export const DAY_PART_LABEL: Record<DayPart, string> = { morning: 'Өглөө', day: 'Өдөр', evening: 'Орой' }

/** Before 12:00, before 18:00, then evening — the time grid's three groups. */
export function dayPart(instant: string | Date): DayPart {
  const hour = Number(slotTime(instant).slice(0, 2))
  if (hour < 12) return 'morning'
  return hour < 18 ? 'day' : 'evening'
}

/**
 * Customers are told when their time starts and to come a little early, never
 * when it ends: "11:00 — 11:45" read as a window they could arrive in. How
 * long a service takes is the barber's business; the end time only blocks
 * the chair (and the calendar file).
 */
export const ARRIVE_EARLY_MINUTES = 10
export const ARRIVE_LABEL = 'Ирэх'
/** Shown next to the start time, so "before" needs no "before what". */
export const ARRIVE_NOTE = `${ARRIVE_EARLY_MINUTES} минутын өмнө`

/** "45 мин", "1 цаг", "1 цаг 15 мин" */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} мин`
  return m === 0 ? `${h} цаг` : `${h} цаг ${m} мин`
}

/** "2026-10" for the month a date falls in. */
export function monthOf(date: IsoDate): string {
  return date.slice(0, 7)
}

export function addMonths(month: string, n: number): string {
  const index = Number(month.slice(0, 4)) * 12 + (Number(month.slice(5, 7)) - 1) + n
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`
}

/**
 * The cells of a Monday-first month grid: leading nulls for the days before
 * the 1st, then every date of the month.
 */
export function monthGrid(month: string): (IsoDate | null)[] {
  assert(/^\d{4}-\d{2}$/.test(month), 'a month is YYYY-MM')
  const first = `${month}-01`
  const cells: (IsoDate | null)[] = Array(isoWeekday(first) - 1).fill(null)
  // Ends when the date rolls into the next month: at most 31 steps.
  for (let d = first; monthOf(d) === month; d = addDays(d, 1)) cells.push(d)
  assert(cells.length <= 6 * 7, 'a month fits a six-week grid')
  return cells
}

/**
 * The phone's day rows: whole Monday-to-Sunday weeks covering `dates`. The
 * first week starts on the Monday on or before the first date and the last
 * ends on the Sunday on or after the last one, so every row reads Да … Ня
 * whatever weekday today is. The days outside `dates` fill the edges.
 */
export function weekRows(dates: IsoDate[]): IsoDate[][] {
  const first = dates[0]
  const last = dates.at(-1)
  if (first === undefined || last === undefined) return []
  assert(first <= last, 'dates are in ascending order')

  const rowsMax = Math.ceil(dates.length / 7) + 1
  const rows: IsoDate[][] = []
  for (let monday = addDays(first, 1 - isoWeekday(first)); monday <= last; monday = addDays(monday, 7)) {
    assert(rows.length < rowsMax, 'dates span no more weeks than they could fill')
    rows.push(Array.from({ length: 7 }, (_, i) => addDays(monday, i)))
  }
  assert(isoWeekday(rows[0]![0]!) === 1, 'a row starts on Monday')
  assert(rows.at(-1)!.at(-1)! >= last, 'the rows reach the last date')
  return rows
}
