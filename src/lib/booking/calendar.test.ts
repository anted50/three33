import { describe, expect, it } from 'vitest'
import { addDays, addMonths, dayTitle, formatDuration, isEvening, monthGrid, monthTitle, slotTime, todayUb, weekdayShort, weekRows } from './calendar'

describe('booking calendar', () => {
  it('reads a slot in Ulaanbaatar time, whatever the instant says', () => {
    expect(slotTime('2026-10-29T06:30:00.000Z')).toBe('14:30')
    expect(slotTime('2026-10-29T14:30:00+08:00')).toBe('14:30')
  })

  it('puts the moon on slots from 18:00', () => {
    expect(isEvening('2026-10-29T09:59:00Z')).toBe(false)
    expect(isEvening('2026-10-29T10:00:00Z')).toBe(true)
  })

  it('takes today from Ulaanbaatar, not UTC', () => {
    // 20:00 UTC on the 24th is already 04:00 on the 25th in UB.
    expect(todayUb(new Date('2026-10-24T20:00:00Z'))).toBe('2026-10-25')
  })

  it('names days and months in Mongolian', () => {
    expect(dayTitle('2026-10-29')).toBe('Пүрэв, 10-р сарын 29')
    expect(weekdayShort('2026-10-25')).toBe('Ня')
    expect(monthTitle('2026-10')).toBe('2026 оны 10-р сар')
  })

  it('says durations the way the barber does', () => {
    expect(formatDuration(45)).toBe('45 мин')
    expect(formatDuration(60)).toBe('1 цаг')
    expect(formatDuration(75)).toBe('1 цаг 15 мин')
  })

  it('pads a Monday-first month grid before the 1st', () => {
    // October 2026 starts on a Thursday: three empty cells.
    const grid = monthGrid('2026-10')
    expect(grid.slice(0, 4)).toEqual([null, null, null, '2026-10-01'])
    expect(grid.at(-1)).toBe('2026-10-31')
    expect(grid).toHaveLength(34)
  })

  it('cuts the phone row into Monday-to-Sunday weeks whatever day it starts on', () => {
    // 2026-12-17 is a Thursday: the first row goes back to Monday the 14th.
    const dates = Array.from({ length: 10 }, (_, i) => addDays('2026-12-17', i))
    const rows = weekRows(dates)
    expect(rows).toHaveLength(2)
    expect(rows[0]![0]).toBe('2026-12-14')
    expect(rows[0]![6]).toBe('2026-12-20')
    expect(rows[1]![0]).toBe('2026-12-21')
    expect(rows[1]![6]).toBe('2026-12-27')
    expect(rows.flat().map(weekdayShort).slice(0, 7)).toEqual(['Да', 'Мя', 'Лх', 'Пү', 'Ба', 'Бя', 'Ня'])
  })

  it('keeps a row that starts on Monday as it is, and has no rows for no dates', () => {
    expect(weekRows(['2026-12-14'])).toEqual([Array.from({ length: 7 }, (_, i) => addDays('2026-12-14', i))])
    expect(weekRows(['2026-12-20'])[0]![0]).toBe('2026-12-14')
    expect(weekRows([])).toEqual([])
  })

  it('steps months across a year end', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01')
    expect(addMonths('2027-01', -1)).toBe('2026-12')
  })
})
