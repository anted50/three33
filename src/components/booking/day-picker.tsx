import { useState } from 'react'
import { addMonths, dayOfMonth, monthGrid, monthOf, monthShort, todayUb, weekdayShort } from '~/lib/booking/calendar'
import type { IsoDate } from '~/lib/booking/calendar'
import { cn } from '~/lib/utils'
import { ChevronLeft, ChevronRight } from './icons'

interface PickerProps {
  /** Every date we have slots for (open or not), in order. */
  dates: IsoDate[]
  /** Dates with at least one free time. */
  open: Set<IsoDate>
  selected: IsoDate | null
  onSelect: (date: IsoDate) => void
}

/** The month and its two arrows, over the day row and over the calendar. */
const HEAD = 'mb-3.5 flex items-center justify-between'
const MONTH = 'text-xs font-semibold tracking-widest uppercase'
const NAV = 'flex gap-1.5'
const NAV_BUTTON = 'flex size-7.5 items-center justify-center border bg-white disabled:opacity-35'

/** Day squares in the phone's row; the arrows page a week at a time. */
const ROW_DAYS = 7

/**
 * Phone: "2026 · 10-р сар" with ‹ › arrows over a row of seven day squares,
 * the weekday above each and a green dot under the open ones. Desktop: the
 * month calendar. The breakpoint shows one or the other.
 */
export function DayPicker(props: PickerProps) {
  return (
    <div>
      <DayRow {...props} />
      <div className="hidden xl:block">
        <MonthCalendar {...props} />
      </div>
    </div>
  )
}

function DayRow(props: PickerProps) {
  const { dates, selected } = props
  // Start on the week that holds the chosen day, so it is never off screen.
  const selectedIndex = selected ? dates.indexOf(selected) : -1
  const [page, setPage] = useState(() => Math.max(0, Math.floor(selectedIndex / ROW_DAYS)))
  const lastPage = Math.max(0, Math.ceil(dates.length / ROW_DAYS) - 1)
  const row = dates.slice(page * ROW_DAYS, (page + 1) * ROW_DAYS)

  return (
    <div className="xl:hidden">
      <div className={HEAD}>
        <span className={MONTH}>{monthShort(row[0] ?? todayUb())}</span>
        <div className={NAV}>
          <button type="button" className={NAV_BUTTON} aria-label="Өмнөх 7 хоног" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className={NAV_BUTTON}
            aria-label="Дараах 7 хоног"
            disabled={page >= lastPage}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {row.map((date) => (
          <DaySquare key={date} date={date} {...props} />
        ))}
      </div>
    </div>
  )
}

function DaySquare({ date, open, selected, onSelect }: { date: IsoDate } & Omit<PickerProps, 'dates'>) {
  const isOpen = open.has(date)
  const isSelected = date === selected
  return (
    <button
      type="button"
      className="group flex flex-col items-center gap-1.5 bg-transparent p-0"
      data-selected={isSelected}
      data-open={isOpen}
      disabled={!isOpen}
      onClick={() => onSelect(date)}
      aria-pressed={isSelected}
      aria-label={`${weekdayShort(date)} ${dayOfMonth(date)}${isOpen ? '' : ', сул цаггүй'}`}
    >
      <span className="text-2xs tracking-wider text-muted-foreground uppercase group-data-[selected=true]:font-semibold group-data-[selected=true]:text-ink">
        {weekdayShort(date)}
      </span>
      {/* A closed day is struck through and flat; the picked one is black. */}
      <span
        className={cn(
          'flex aspect-square w-full max-w-11.5 items-center justify-center border text-md font-semibold',
          'group-disabled:border-transparent group-disabled:bg-surface-2 group-disabled:text-line-strong group-disabled:line-through',
          'group-data-[selected=true]:border-ink group-data-[selected=true]:bg-ink group-data-[selected=true]:text-white',
        )}
      >
        {dayOfMonth(date)}
      </span>
      <i className="size-1 rounded-md group-data-[open=true]:bg-ok" />
    </button>
  )
}

/** The grid's day cell by state. An open or picked day carries a dot under its number. */
const CAL_DAY = {
  open: 'hover:bg-surface after:absolute after:bottom-0.75 after:size-1 after:rounded-md after:bg-ok',
  selected:
    'bg-ink font-semibold text-white after:absolute after:bottom-0.75 after:size-1 after:rounded-md after:bg-white',
  closed: 'text-line-strong line-through',
  out: 'text-line-strong',
} as const

/** The month grid: struck through when closed, a green dot when open. */
export function MonthCalendar({ dates, open, selected, onSelect }: PickerProps) {
  const today = todayUb()
  const first = monthOf(dates[0] ?? today)
  const last = monthOf(dates.at(-1) ?? today)
  const [month, setMonth] = useState(() => monthOf(selected ?? first))
  const known = new Set(dates)

  return (
 
    <div className="border p-4">
      <div className={HEAD}>
        <span className={MONTH}>{monthShort(`${month}-01`)}</span>
        <div className={NAV}>
          <button type="button" className={NAV_BUTTON} aria-label="Өмнөх сар" disabled={month <= first} onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" className={NAV_BUTTON} aria-label="Дараах сар" disabled={month >= last} onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-[repeat(7,1fr)] gap-0.5 text-center" role="grid">
        {['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'].map((w) => (
          <span key={w} className="pt-1 pb-2.5 text-3xs tracking-wider text-muted-foreground uppercase">
            {w}
          </span>
        ))}
        {monthGrid(month).map((date, i) => {
          if (date === null) return <span key={`pad-${i}`} />
          const state = date === selected ? 'selected' : open.has(date) ? 'open' : known.has(date) ? 'closed' : 'out'
          return (
            <button
              key={date}
              type="button"
              className={cn(
                'relative flex h-9 items-center justify-center bg-transparent text-sm font-medium',
                CAL_DAY[state],
                // Today is bold, unless it is the picked day, which is semibold.
                date === today && state !== 'selected' && 'font-bold',
              )}
              disabled={!open.has(date)}
              onClick={() => onSelect(date)}
            >
              {dayOfMonth(date)}
            </button>
          )
        })}
      </div>
    </div>
  )
}
