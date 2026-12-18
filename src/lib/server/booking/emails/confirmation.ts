import { and, asc, eq, isNull } from 'drizzle-orm'
import { db } from '~/db'
import { type Appointment, appointments } from '~/db/schema'
import { assert } from '~/lib/assert'
import { ARRIVE_LABEL, ARRIVE_NOTE } from '~/lib/booking/calendar'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { SHOP } from '~/lib/booking/shop'
import { formatMnt } from '~/lib/money'
import { localStamp, localStampWithDay, sendBookingEmail } from './layout'

/**
 * The booking confirmation. Sent once when a booking is confirmed — its fee
 * paid online, or an admin entering it — never for a hold, and again only
 * when an admin resends it. `confirmation_sent_at` is claimed before
 * sending, so a QPay callback and a poll confirming the same booking can't
 * both send it; a failed send releases the claim so a retry can.
 */

export type ConfirmationOutcome = 'sent' | 'already_sent' | 'mail_disabled' | 'not_confirmed' | 'no_email'

/** Most rows one booking can have (lib/booking/cart.ts). */
const ROWS_MAX = BOOKING_ITEMS_MAX

/**
 * One email for the whole booking: every time booked under `bookingNo` (a
 * cart of times shares one number) that is still booked.
 *
 * `force` (an admin resending) skips the claim, and so must never release
 * one: a failed resend leaves the first send's stamp in place.
 */
export async function sendConfirmation(bookingNo: string, options: { force?: boolean } = {}): Promise<ConfirmationOutcome> {
  const force = options.force === true
  const booked = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.bookingNo, bookingNo), eq(appointments.status, 'booked')))
    .orderBy(asc(appointments.startsAt))
    .limit(ROWS_MAX + 1)
  assert(booked.length <= ROWS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  const [first] = booked
  if (!first) return 'not_confirmed'
  if (!first.customerEmail) return 'no_email'

  if (!force) {
    const claimed = await claimConfirmation(bookingNo)
    if (!claimed) return 'already_sent'
  }

  let sent: boolean
  try {
    sent = await sendBookingEmail(confirmationEmail(booked, first.customerEmail))
  } catch (error) {
    if (!force) await releaseConfirmation(bookingNo)
    throw error
  }

  if (!sent) {
    if (!force) await releaseConfirmation(bookingNo)
    return 'mail_disabled'
  }
  if (force) await db.update(appointments).set({ confirmationSentAt: new Date() }).where(eq(appointments.bookingNo, bookingNo))
  return 'sent'
}

/**
 * Stamps confirmation_sent_at on the booking's rows unless set; true when
 * this call stamped them. One statement, so the rows are claimed together.
 */
async function claimConfirmation(bookingNo: string): Promise<boolean> {
  const claimed = await db
    .update(appointments)
    .set({ confirmationSentAt: new Date() })
    .where(and(eq(appointments.bookingNo, bookingNo), isNull(appointments.confirmationSentAt)))
    .returning({ id: appointments.id })
  assert(claimed.length <= ROWS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  return claimed.length > 0
}

/** Gives the claim back after a failed send, so a retry can send. */
async function releaseConfirmation(bookingNo: string): Promise<void> {
  await db.update(appointments).set({ confirmationSentAt: null }).where(eq(appointments.bookingNo, bookingNo))
}

/** Where to come, the way the booking page says it. */
export const SHOP_ADDRESS = `${SHOP.address}, ${SHOP.district}`

/**
 * The email for a booking's times, earliest first. One time reads as it
 * always did; several are listed one row each, service then time.
 */
export function confirmationEmail(booked: Appointment[], email: string) {
  assert(booked.length > 0, 'a confirmation is for at least one time')
  const sorted = [...booked].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  const first = sorted[0]!
  const when = localStamp(first.startsAt)
  const times: Array<[string, string]> =
    sorted.length === 1
      ? [
          ['Үйлчилгээ', first.serviceName],
          ['Цаг', localStampWithDay(first.startsAt)],
        ]
      : sorted.map((appointment, index) => [`${index + 1}. ${appointment.serviceName}`, localStampWithDay(appointment.startsAt)])
  const rows: Array<[string, string]> = [
    ['Захиалгын дугаар', first.bookingNo],
    ...times,
    [ARRIVE_LABEL, ARRIVE_NOTE],
    ['Хаяг', SHOP_ADDRESS],
  ]
  // An admin-entered booking has no fee, so there is nothing paid to show.
  const fee = sorted.reduce((sum, appointment) => sum + appointment.bookingFee, 0)
  const paid = fee > 0
  if (paid) rows.push(['Урьдчилгаа төлсөн', formatMnt(fee)])
  // Changes go through a phone call, so the email carries the number. A paid
  // booking is also told, in writing, that the fee is not refunded: the
  // booking page keeps that out of the way of paying.
  const contact = `Цагаа өөрчлөх эсвэл цуцлах бол бидэнтэй холбогдоно уу: ${SHOP.phone}`
  const more = sorted.length > 1 ? ` (+${sorted.length - 1})` : ''
  return {
    to: { email, name: first.customerName },
    subject: `Цаг баталгаажлаа — ${when}${more}`,
    heading: 'Цаг захиалга баталгаажлаа',
    headline: `${when}${more}`,
    rows,
    footnote: paid ? `Урьдчилгаа буцаагдахгүй. ${contact}` : contact,
  }
}
