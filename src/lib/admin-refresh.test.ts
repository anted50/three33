import { describe, expect, it } from 'vitest'
import {
  REFRESH_INTERVAL_DEFAULT,
  isMidEdit,
  newOnlineBookings,
  parseRefreshInterval,
  refreshDelay,
  refreshIntervalLabel,
  type EditProbe,
  type SeenAppointment,
} from './admin-refresh'

describe('parseRefreshInterval', () => {
  it('reads a stored interval back', () => {
    expect(parseRefreshInterval('180')).toBe(180)
    expect(parseRefreshInterval('0')).toBe(0)
  })

  it('falls back to the default for nothing stored or a value it does not offer', () => {
    expect(parseRefreshInterval(null)).toBe(REFRESH_INTERVAL_DEFAULT)
    expect(parseRefreshInterval('45')).toBe(REFRESH_INTERVAL_DEFAULT)
    expect(parseRefreshInterval('soon')).toBe(REFRESH_INTERVAL_DEFAULT)
    expect(parseRefreshInterval('')).toBe(REFRESH_INTERVAL_DEFAULT)
  })
})

describe('refreshIntervalLabel', () => {
  it('names off and whole minutes', () => {
    expect(refreshIntervalLabel(0)).toBe('Гараар')
    expect(refreshIntervalLabel(300)).toBe('5 мин тутам')
  })
})

describe('refreshDelay', () => {
  it('waits out the rest of the interval', () => {
    expect(refreshDelay(60, 10_000, 25_000)).toBe(45_000)
  })

  it('is due at once when the interval has passed, as after a hidden tab', () => {
    expect(refreshDelay(120, 0, 500_000)).toBe(0)
  })
})

function probe({ dialog = false, active = null }: { dialog?: boolean; active?: Partial<NonNullable<EditProbe['activeElement']>> & { inControl?: boolean } | null }): EditProbe {
  return {
    querySelector: () => (dialog ? {} : null),
    activeElement: active && {
      tagName: active.tagName ?? 'DIV',
      type: active.type,
      isContentEditable: active.isContentEditable ?? false,
      closest: () => (active.inControl ? {} : null),
    },
  }
}

describe('isMidEdit', () => {
  it('waits while a dialog is open', () => {
    expect(isMidEdit(probe({ dialog: true }))).toBe(true)
  })

  it('waits while a text field, select or textarea has focus', () => {
    expect(isMidEdit(probe({ active: { tagName: 'INPUT', type: 'text' } }))).toBe(true)
    expect(isMidEdit(probe({ active: { tagName: 'INPUT', type: 'date' } }))).toBe(true)
    expect(isMidEdit(probe({ active: { tagName: 'TEXTAREA' } }))).toBe(true)
    expect(isMidEdit(probe({ active: { tagName: 'SELECT' } }))).toBe(true)
    expect(isMidEdit(probe({ active: { tagName: 'DIV', isContentEditable: true } }))).toBe(true)
  })

  it('goes ahead on a button, a checkbox, nothing focused, or its own picker', () => {
    expect(isMidEdit(probe({ active: { tagName: 'BUTTON' } }))).toBe(false)
    expect(isMidEdit(probe({ active: { tagName: 'INPUT', type: 'checkbox' } }))).toBe(false)
    expect(isMidEdit(probe({ active: null }))).toBe(false)
    expect(isMidEdit(probe({ active: { tagName: 'SELECT', inControl: true } }))).toBe(false)
  })
})

describe('newOnlineBookings', () => {
  const a = (bookingNo: string, over: Partial<SeenAppointment> = {}): SeenAppointment => ({
    bookingNo,
    source: 'online',
    status: 'booked',
    ...over,
  })

  it('finds customer bookings it had not seen, one per booking number', () => {
    const seen = new Set(['B1'])
    const next = [a('B1'), a('B2'), a('B2'), a('B3')]
    expect(newOnlineBookings(seen, next)).toEqual(['B2', 'B3'])
  })

  it('leaves out the admin’s own entries and cancellations', () => {
    const next = [a('B1', { source: 'admin' }), a('B2', { status: 'cancelled' })]
    expect(newOnlineBookings(new Set(), next)).toEqual([])
  })
})
