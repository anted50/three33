import { randomInt } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import { db } from '~/db'
import { exists, guard } from '~/db/atomic'
import { appointments } from '~/db/schema'
import { localDateOf } from './time'

/**
 * Booking numbers: BK-260929-7QF4. Same reasoning as orders/order-no.ts —
 * random, not a counter (no volume leak, no lock), no I/O/0/1 so it survives
 * being read over the phone, and only letters, digits and hyphens because
 * QPay's sender_invoice_no allows nothing else.
 */
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'

export function generateBookingNo(now = new Date()): string {
  let suffix = ''
  for (let i = 0; i < 4; i++) suffix += ALPHABET[randomInt(ALPHABET.length)]
  return `BK-${localDateOf(now).slice(2).replaceAll('-', '')}-${suffix}`
}

/**
 * Times booked together share one number (book.ts), so the index on it is
 * not unique, and two separate bookings must never draw the same one: this
 * guard, in the same batch as the insert, refuses a number already in use.
 */
export function bookingNoUnused(bookingNo: string) {
  return guard(
    sql`not ${exists(db.select({ id: appointments.id }).from(appointments).where(eq(appointments.bookingNo, bookingNo)))}`,
    BOOKING_NO_TAKEN,
  )
}

export const BOOKING_NO_TAKEN = 'BOOKING_NO_TAKEN'

/** Draws before giving up: 32⁴ numbers a day make a second clash in a row all but impossible. */
export const BOOKING_NO_ATTEMPTS = 3
