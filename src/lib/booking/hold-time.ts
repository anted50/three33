/**
 * How long a customer has to pay the booking fee before their time is let
 * go. Set in admin (Үйлчилгээ page) and read when a hold is created; a hold
 * keeps the deadline it was given. Shared by the server and the admin page,
 * so it holds no server code.
 *
 * Late money is not lost whatever this is: before deleting an unpaid hold,
 * the sweep asks QPay once more (booking/sweep.ts).
 */

/** The lengths admin may choose. Under 5 minutes is too short to open a bank app and pay. */
export const HOLD_MINUTES_CHOICES = [5, 10, 15, 20, 30] as const

export type HoldMinutes = (typeof HOLD_MINUTES_CHOICES)[number]

/** Until admin chooses one. */
export const HOLD_MINUTES_DEFAULT: HoldMinutes = 15

export function isHoldMinutes(value: number): value is HoldMinutes {
  return (HOLD_MINUTES_CHOICES as readonly number[]).includes(value)
}
