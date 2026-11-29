/**
 * The gap between the start times a customer is offered — 10:00, 10:15,
 * 10:30… at 15. Set in admin (Үйлчилгээ page) and read by the public slots
 * API. Shared by the server and the admin page, so it holds no server code.
 */

/** The gaps admin may choose. Each divides an hour evenly or is the hour. */
export const SLOT_STEP_CHOICES = [15, 30, 45, 60] as const

export type SlotStep = (typeof SLOT_STEP_CHOICES)[number]

/** Until admin chooses one. */
export const SLOT_STEP_DEFAULT: SlotStep = 15

export function isSlotStep(value: number): value is SlotStep {
  return (SLOT_STEP_CHOICES as readonly number[]).includes(value)
}
