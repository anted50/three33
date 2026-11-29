import { useState } from 'react'
import { addMonths, dayOfMonth, monthGrid, monthOf, monthShort, todayUb, weekdayShort } from '~/lib/booking/calendar'
import type { IsoDate } from '~/lib/booking/calendar'
import { ChevronLeft, ChevronRight } from './icons'

interface PickerProps {
  /** Every date we have slots for (open or not), in order. */
  dates: IsoDate[]
  /** Dates with at least one free time. */
  open: Set<IsoDate>
  selected: IsoDate | null
  onSelect: (date: IsoDate) => void
}

/** Day squares in the phone's row; the arrows page a week at a time. */
const ROW_DAYS = 7

/**
 * Phone: "2026 · 10-р сар" with ‹ › arrows over a row of seven day squares,
 * the weekday above each and a green dot under the open ones. Desktop: the
 * month calendar. booking.css shows one or the other.
 */
export function DayPicker(props: PickerProps) {
  return (
    <div className="bk-days">
      <DayRow {...props} />
      <div className="bk-days__month">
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
    <div className="bk-row7">
      <div className="bk-row7__head">
        <span className="bk-row7__month">{monthShort(row[0] ?? todayUb())}</span>
        <div className="bk-nav">
          <button type="button" aria-label="Өмнөх 7 хоног" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Дараах 7 хоног" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="bk-row7__days">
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
      className="bk-day"
      data-selected={isSelected}
      data-open={isOpen}
      disabled={!isOpen}
      onClick={() => onSelect(date)}
      aria-pressed={isSelected}
      aria-label={`${weekdayShort(date)} ${dayOfMonth(date)}${isOpen ? '' : ' — сул цаггүй'}`}
    >
      <span className="bk-day__wd">{weekdayShort(date)}</span>
      <span className="bk-day__sq">{dayOfMonth(date)}</span>
      <i className="bk-day__dot" />
    </button>
  )
}

/** The month grid: struck through when closed, a green dot when open. */
export function MonthCalendar({ dates, open, selected, onSelect }: PickerProps) {
  const today = todayUb()
  const first = monthOf(dates[0] ?? today)
  const last = monthOf(dates.at(-1) ?? today)
  const [month, setMonth] = useState(() => monthOf(selected ?? first))
  const known = new Set(dates)

  return (
    <div className="bk-cal">
      <div className="bk-row7__head">
        <span className="bk-row7__month">{monthShort(`${month}-01`)}</span>
        <div className="bk-nav">
          <button type="button" aria-label="Өмнөх сар" disabled={month <= first} onClick={() => setMonth(addMonths(month, -1))}>
            <ChevronLeft size={16} />
          </button>
          <button type="button" aria-label="Дараах сар" disabled={month >= last} onClick={() => setMonth(addMonths(month, 1))}>
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="bk-cal__grid" role="grid">
        {['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'].map((w) => (
          <span key={w} className="bk-cal__wd">
            {w}
          </span>
        ))}
        {monthGrid(month).map((date, i) =>
          date === null ? (
            <span key={`pad-${i}`} />
          ) : (
            <button
              key={date}
              type="button"
              className="bk-cal__day"
              data-state={date === selected ? 'selected' : open.has(date) ? 'open' : known.has(date) ? 'closed' : 'out'}
              data-today={date === today}
              disabled={!open.has(date)}
              onClick={() => onSelect(date)}
            >
              {dayOfMonth(date)}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
