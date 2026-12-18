import { createHash } from 'node:crypto'
import { asc, eq } from 'drizzle-orm'
import { db } from '~/db'
import { type AppointmentStatus, appointments } from '~/db/schema'
import { assert } from '~/lib/assert'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { ApiError } from '../api/errors'
import { safeCompare } from '../auth/session'

/**
 * The customer's view of their booking, reached with the private token they
 * got when booking. A wrong token and a hold that was deleted (never paid)
 * look the same from outside — "not booked" — so the endpoint can't be used
 * to probe booking numbers.
 */

const notBooked = () => new ApiError(404, 'NOT_BOOKED', 'This time was not booked')

/** Checked against the status enum at compile time, so a new status needs a state here. */
const STATE = { pending: 'holding', booked: 'confirmed', cancelled: 'cancelled' } as const satisfies Record<AppointmentStatus, string>

export async function findByToken(bookingNo: string, token: string) {
  assert(token.length > 0, 'findByToken: the route requires a token')
  const [row] = await db.select().from(appointments).where(eq(appointments.bookingNo, bookingNo)).limit(1)
  const hash = createHash('sha256').update(token).digest('hex')
  if (!row || !safeCompare(hash, row.accessTokenHash)) throw notBooked()
  assert(row.bookingNo === bookingNo, 'findByToken: the row is the booking asked for')
  return row
}

/**
 * The booking: all its times (a cart shares one number). Held and confirmed
 * together, so while held every row is pending. Once paid, an admin may
 * cancel one time and not another: the booking reads as confirmed while any
 * time is still booked, listing only those, and as cancelled when none is.
 */
export async function bookingStatus(bookingNo: string, token: string) {
  const appointment = await findByToken(bookingNo, token)
  const rows = await db
    .select()
    .from(appointments)
    .where(eq(appointments.bookingNo, bookingNo))
    .orderBy(asc(appointments.startsAt))
    .limit(BOOKING_ITEMS_MAX + 1)
  assert(rows.length >= 1, 'the row findByToken found is one of them')
  assert(rows.length <= BOOKING_ITEMS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  const status: AppointmentStatus = rows.some((row) => row.status === 'pending')
    ? 'pending'
    : rows.some((row) => row.status === 'booked')
      ? 'booked'
      : 'cancelled'
  const state = STATE[status]
  const shown = status === 'cancelled' ? rows : rows.filter((row) => row.status === status)
  return {
    bookingNo: appointment.bookingNo,
    state,
    items: shown.map((row) => ({ service: row.serviceName, startsAt: row.startsAt, endsAt: row.endsAt })),
    customerName: appointment.customerName,
    // Every time's fee: a cancelled time's fee is not refunded either.
    bookingFee: rows.reduce((sum, row) => sum + row.bookingFee, 0),
    feePaid: appointment.paidAt !== null,
    // heldAt lets the payment page draw the time left as a share of the whole
    // hold, which is as long as admin's setting was when it was made.
    ...(state === 'holding' ? { heldAt: appointment.createdAt, expiresAt: appointment.expiresAt, invoice: appointment.invoicePayload } : {}),
  }
}
