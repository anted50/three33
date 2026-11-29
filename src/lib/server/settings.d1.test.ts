import { describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { db } from '~/db'
import { settings } from '~/db/schema'
import { HOLD_MINUTES_DEFAULT } from '~/lib/booking/hold-time'
import { SLOT_STEP_DEFAULT } from '~/lib/booking/slot-step'
import { loadHoldMinutes, loadSlotStep, saveHoldMinutes, saveSlotStep } from './settings'

/** The booking start-time gap, stored in the settings table on a real local D1. */
describe('slot step setting', () => {
  it('reads the default until admin saves one, then what was saved', async () => {
    await db.delete(settings).where(eq(settings.key, 'booking_slot_step'))
    expect(await loadSlotStep()).toBe(SLOT_STEP_DEFAULT)

    await saveSlotStep(45)
    expect(await loadSlotStep()).toBe(45)

    await saveSlotStep(30)
    expect(await loadSlotStep()).toBe(30)
  })

  it('keeps the payment hold time apart from the gap', async () => {
    await db.delete(settings).where(eq(settings.key, 'booking_hold_minutes'))
    expect(await loadHoldMinutes()).toBe(HOLD_MINUTES_DEFAULT)
    await saveHoldMinutes(10)
    await saveSlotStep(60)
    expect(await loadHoldMinutes()).toBe(10)
    expect(await loadSlotStep()).toBe(60)
  })

  it('reads a hand-edited value that is not a choice as the default', async () => {
    await db
      .insert(settings)
      .values({ key: 'booking_slot_step', value: '7' })
      .onConflictDoUpdate({ target: settings.key, set: { value: '7' } })
    expect(await loadSlotStep()).toBe(SLOT_STEP_DEFAULT)
  })
})
