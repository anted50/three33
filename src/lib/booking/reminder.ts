/**
 * How long before a booking the barber is told the next client is coming.
 * Set in admin (Үйлчилгээ page); read by the reminder job, which runs every
 * 5 minutes on production, so a reminder lands within 5 minutes of this.
 * Shared by the server and the admin page, so it holds no server code.
 */

export const REMINDER_MINUTES_CHOICES = [10, 15, 30, 60] as const

export type ReminderMinutes = (typeof REMINDER_MINUTES_CHOICES)[number]

/** Until admin chooses one. */
export const REMINDER_MINUTES_DEFAULT: ReminderMinutes = 15

export function isReminderMinutes(value: number): value is ReminderMinutes {
  return (REMINDER_MINUTES_CHOICES as readonly number[]).includes(value)
}
