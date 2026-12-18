import { and, eq, isNull, lt, or } from 'drizzle-orm'
import { db } from '~/db'
import { atomic, changed } from '~/db/atomic'
import { appointments } from '~/db/schema'
import { assert } from '~/lib/assert'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { isGuardFailure } from '../api/db-errors'
import { notFound } from '../api/errors'
import { inBackground } from '../background'
import { getQpayProvider } from '../payments/qpay'
import { sendConfirmation } from './emails/confirmation'
import { notifyNewBooking } from './notifications'

/**
 * Confirms a booking when QPay says its fee is paid — the only way a booking
 * becomes confirmed. Called by the customer's page polling, by QPay's
 * callback, and by the sweep; the status guard lets exactly one of them win,
 * and the confirmation email goes out after it.
 *
 * A booking is every row with its booking number (a cart of times, book.ts):
 * they share one invoice, so one payment of their summed fee confirms them
 * all in one statement.
 */


/** A poll or callback asks QPay at most this often per booking. */
const CHECK_INTERVAL_MS = 3_000

export async function checkBookingFee(bookingNo: string) {
  const rows = await db
    .select({ status: appointments.status, invoiceId: appointments.qpayInvoiceId, fee: appointments.bookingFee })
    .from(appointments)
    .where(eq(appointments.bookingNo, bookingNo))
    .limit(BOOKING_ITEMS_MAX + 1)
  if (rows.length === 0) throw notFound('Booking')
  assert(rows.length <= BOOKING_ITEMS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  const [first] = rows
  assert(first, 'a found booking has a row')
  // Held, confirmed and swept together, so the rows never disagree while pending.
  if (first.status !== 'pending') return { status: first.status, checked: false }
  assert(rows.every((row) => row.status === 'pending' && row.invoiceId === first.invoiceId), 'a held booking\'s rows move together')
  // No invoice yet: the hold is still being written (book.ts), nothing to ask.
  if (!first.invoiceId) return { status: first.status, checked: false }
  const fee = rows.reduce((sum, row) => sum + row.fee, 0)
  assert(Number.isInteger(fee), 'a booking fee is whole mungu')
  assert(fee > 0, 'an online hold always carries a fee')

  const claimed = await claimCheck(bookingNo)
  if (!claimed) return { status: first.status, checked: false }

  const result = await getQpayProvider().checkInvoice(first.invoiceId, fee)
  if (result.outcome !== 'paid') return { status: first.status, checked: true, outcome: result.outcome }
  assert(result.providerPaymentId, 'a paid QPay check carries its payment id')

  try {
    await atomic([
      db
        .update(appointments)
        .set({ status: 'booked', paidAt: new Date(), qpayPaymentId: result.providerPaymentId, expiresAt: null })
        .where(and(eq(appointments.bookingNo, bookingNo), eq(appointments.status, 'pending'))),
      changed('ALREADY_CONFIRMED'),
    ])
  } catch (error) {
    // Someone else (the callback, a poll, the sweep) confirmed it first.
    if (isGuardFailure(error, 'ALREADY_CONFIRMED')) return { status: 'booked' as const, checked: true, outcome: result.outcome }
    throw error
  }

  inBackground(`booking confirmation ${bookingNo}`, sendConfirmation(bookingNo))
  // Only the one caller that confirmed it gets here, so the barber hears once.
  inBackground(`new booking notification ${bookingNo}`, notifyNewBooking(bookingNo))
  return { status: 'booked' as const, checked: true, outcome: result.outcome }
}

/** QPay's callback names one row (book.ts); this settles the booking it belongs to. */
export async function checkBookingFeeOfAppointment(appointmentId: string) {
  const [row] = await db
    .select({ bookingNo: appointments.bookingNo })
    .from(appointments)
    .where(eq(appointments.id, appointmentId))
    .limit(1)
  if (!row) throw notFound('Booking')
  return checkBookingFee(row.bookingNo)
}

/**
 * Takes the right to ask QPay now, at most once per CHECK_INTERVAL_MS per
 * booking (all its rows). Claimed before the call, so concurrent polls can't all reach QPay.
 */
async function claimCheck(bookingNo: string): Promise<boolean> {
  const now = new Date()
  const claimed = await db
    .update(appointments)
    .set({ lastCheckedAt: now })
    .where(
      and(
        eq(appointments.bookingNo, bookingNo),
        or(isNull(appointments.lastCheckedAt), lt(appointments.lastCheckedAt, new Date(now.getTime() - CHECK_INTERVAL_MS))),
      ),
    )
    .returning({ id: appointments.id })
  // One statement stamps every row or none, so a booking is claimed whole.
  assert(claimed.length <= BOOKING_ITEMS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  return claimed.length > 0
}
