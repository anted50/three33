import { createHash, randomBytes } from 'node:crypto'
import { and, eq, gt, gte, lt, lte, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '~/db'
import { atomic, exists, guard } from '~/db/atomic'
import { appointments, availability } from '~/db/schema'
import { assert } from '~/lib/assert'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { isGuardFailure } from '../api/db-errors'
import { ApiError, badRequest, conflict } from '../api/errors'
import { email, phone } from '../api/input'
import { env } from '../env'
import { signCallbackToken } from '../payments/callback-token'
import { getQpayProvider } from '../payments/qpay'
import { loadBookingFee, loadHoldMinutes } from '../settings'
import { BOOKING_NO_ATTEMPTS, BOOKING_NO_TAKEN, bookingNoUnused, generateBookingNo } from './refs'
import { bookableService } from './services'
import { sweepExpiredHoldsNow } from './sweep'
import { addMinutes } from './time'

/**
 * A customer booking a time. Nothing a customer submits is kept unless money
 * arrives, so this writes only a short-lived HOLD — the appointment as
 * `pending` — and asks QPay for the booking-fee invoice. The hold exists so
 * two customers can't pay for the same time (the no-overlap trigger counts
 * pending rows). Paid, the booking is confirmed and emailed (fee.ts); unpaid
 * by expires_at, the sweep deletes it (sweep.ts).
 *
 * Only inside a window the barber opened (schedule.ts).
 *
 * A booking is a cart of times, like products in a shop: each time picked is
 * its own appointment row, and each costs one booking fee. The rows share one
 * booking number, one hold, one fee invoice for the sum, and one payment that
 * confirms them all together. The service itself is still paid at the shop.
 */

const bookingItem = z.object({
  serviceId: z.uuid(),
  startsAt: z.iso.datetime({ offset: true }),
})

export const bookingInput = z.object({
  items: z.array(bookingItem).min(1).max(BOOKING_ITEMS_MAX),
  customerName: z.string().trim().min(1).max(120),
  customerPhone: phone,
  /** Required: it's where the confirmation goes. */
  customerEmail: email,
  note: z.string().trim().max(500).nullish(),
})

export async function createBooking(input: z.infer<typeof bookingInput>) {
  assert(input.items.length >= 1, 'bookingInput asks for at least one time')
  assert(input.items.length <= BOOKING_ITEMS_MAX, 'bookingInput bounds the times')
  // How long the customer has to pay is admin's choice (settings); this hold
  // keeps the deadline it gets now, whatever admin picks later.
  const [fee, holdMinutes] = await Promise.all([loadBookingFee(), loadHoldMinutes()])
  if (!fee) throw conflict('BOOKING_OFF', 'Online booking is not open yet')
  assert(Number.isInteger(fee), 'loadBookingFee returns whole mungu')

  const items = await resolveItems(input.items)
  const now = new Date()
  const past = items.filter((item) => item.startsAt <= now)
  if (past.length > 0) throw badRequest('That time has passed', { startsAt: past.map((item) => item.startsAt) })

  // An expired unpaid hold on these times (or this customer's own, from an
  // earlier try) would refuse the booking until retired: retire it first.
  await sweepExpiredHoldsNow()

  // Read first for clear errors that name the times; the same checks run
  // again inside the batch, since a schedule edit or a second tab may land
  // in between.
  const closed = await itemsWhere(items, async (item) => !(await windowExists(item.startsAt, item.endsAt)))
  if (closed.length > 0) throw notAvailable(closed)
  const taken = await itemsWhere(items, (item) => timeBusy(item.startsAt, item.endsAt))
  if (taken.length > 0) throw timeTaken(taken)
  const [liveHold] = await db.select({ id: appointments.id }).from(appointments).where(liveHoldOf(input)).limit(1)
  if (liveHold) throw holdExists()

  const token = randomBytes(24).toString('base64url')
  const expiresAt = addMinutes(now, holdMinutes)
  const accessTokenHash = createHash('sha256').update(token).digest('hex')
  const rows = items.map((item) => ({ ...item, id: crypto.randomUUID() }))
  const bookingFee = fee * rows.length

  let bookingNo: string | null = null
  for (let attempt = 0; attempt < BOOKING_NO_ATTEMPTS && bookingNo === null; attempt++) {
    bookingNo = await insertHold(generateBookingNo(), rows, { input, fee, expiresAt, accessTokenHash })
  }
  if (bookingNo === null) throw new ApiError(503, 'TRY_AGAIN', 'Please try again')

  // QPay calls back about the first row; fee.ts settles the whole booking.
  const invoice = await issueFeeInvoice(rows[0]!.id, bookingNo, bookingFee)
  return {
    bookingNo,
    token,
    expiresAt,
    items: rows.map((row) => ({ service: row.service.name, startsAt: row.startsAt, endsAt: row.endsAt })),
    bookingFee,
    invoice,
  }
}

/**
 * Writes the hold's rows under `bookingNo` in one batch, re-checking the
 * windows and the customer's other holds. Null when the number turned out
 * to be taken, so the caller draws another.
 */
async function insertHold(
  bookingNo: string,
  rows: (ResolvedItem & { id: string })[],
  hold: { input: z.infer<typeof bookingInput>; fee: number; expiresAt: Date; accessTokenHash: string },
): Promise<string | null> {
  const { input, fee, expiresAt, accessTokenHash } = hold
  try {
    // A clash with another booking or hold aborts here with TIME_TAKEN
    // (the no-overlap trigger, mapped in api/db-errors.ts).
    await atomic([
      bookingNoUnused(bookingNo),
      ...rows.map((row) =>
        guard(exists(db.select({ id: availability.id }).from(availability).where(windowCovers(row.startsAt, row.endsAt))), 'NOT_AVAILABLE'),
      ),
      guard(sql`not ${exists(db.select({ id: appointments.id }).from(appointments).where(liveHoldOf(input)))}`, 'HOLD_EXISTS'),
      db.insert(appointments).values(
        rows.map((row) => ({
          id: row.id,
          bookingNo,
          serviceId: row.service.id,
          serviceName: row.service.name,
          durationMinutes: row.service.durationMinutes,
          status: 'pending' as const,
          startsAt: row.startsAt,
          endsAt: row.endsAt,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          customerEmail: input.customerEmail,
          note: input.note ?? null,
          // Each time costs one fee; the invoice asks for their sum.
          bookingFee: fee,
          expiresAt,
          accessTokenHash,
        })),
      ),
    ])
  } catch (error) {
    if (isGuardFailure(error, BOOKING_NO_TAKEN)) return null
    if (isGuardFailure(error, 'NOT_AVAILABLE')) throw notAvailable([])
    if (isGuardFailure(error, 'HOLD_EXISTS')) throw holdExists()
    throw error
  }
  return bookingNo
}

type ResolvedItem = { service: Awaited<ReturnType<typeof bookableService>>; startsAt: Date; endsAt: Date }

/**
 * Each time with its service and end, sorted. Refuses a cart whose times
 * overlap each other: the barber has one chair.
 */
async function resolveItems(items: z.infer<typeof bookingItem>[]): Promise<ResolvedItem[]> {
  const serviceIds = [...new Set(items.map((item) => item.serviceId))]
  const services = new Map(await Promise.all(serviceIds.map(async (id) => [id, await bookableService(id)] as const)))
  const resolved = items
    .map((item) => {
      const service = services.get(item.serviceId)
      assert(service, 'every item\'s service was looked up')
      const startsAt = new Date(item.startsAt)
      const endsAt = addMinutes(startsAt, service.durationMinutes)
      assert(endsAt > startsAt, 'a service has a positive length')
      return { service, startsAt, endsAt }
    })
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
  for (let index = 1; index < resolved.length; index++) {
    if (resolved[index]!.startsAt < resolved[index - 1]!.endsAt) {
      throw badRequest('Two of the times overlap', { startsAt: [resolved[index - 1]!.startsAt, resolved[index]!.startsAt] })
    }
  }
  return resolved
}

/** The items for which `test` holds, checked one by one (at most BOOKING_ITEMS_MAX). */
async function itemsWhere(items: ResolvedItem[], test: (item: ResolvedItem) => Promise<boolean>): Promise<ResolvedItem[]> {
  assert(items.length <= BOOKING_ITEMS_MAX, 'a cart is bounded')
  const results = await Promise.all(items.map(test))
  return items.filter((_, index) => results[index])
}

async function windowExists(startsAt: Date, endsAt: Date): Promise<boolean> {
  const [window] = await db.select({ id: availability.id }).from(availability).where(windowCovers(startsAt, endsAt)).limit(1)
  return window !== undefined
}

/** Another booking or hold overlaps [startsAt, endsAt). */
async function timeBusy(startsAt: Date, endsAt: Date): Promise<boolean> {
  const [row] = await db
    .select({ id: appointments.id })
    .from(appointments)
    .where(and(ne(appointments.status, 'cancelled'), lt(appointments.startsAt, endsAt), gt(appointments.endsAt, startsAt)))
    .limit(1)
  return row !== undefined
}

/** `details.startsAt` names the times, so the page can drop just those from the cart. */
const timesOf = (items: ResolvedItem[]) => ({ startsAt: items.map((item) => item.startsAt) })

const notAvailable = (items: ResolvedItem[]) => conflict('NOT_AVAILABLE', 'That time is not open for booking', timesOf(items))
const timeTaken = (items: ResolvedItem[]) => conflict('TIME_TAKEN', 'Someone else has that time', timesOf(items))
const holdExists = () => conflict('HOLD_EXISTS', 'You already have a booking waiting for payment')

/** A window the barber opened that holds the whole appointment. */
function windowCovers(startsAt: Date, endsAt: Date) {
  return and(lte(availability.startsAt, startsAt), gte(availability.endsAt, endsAt))
}

/** One unpaid hold per customer at a time, so nobody can squat on times. */
function liveHoldOf(customer: { customerPhone: string; customerEmail: string }) {
  return and(
    eq(appointments.status, 'pending'),
    gt(appointments.expiresAt, new Date()),
    or(eq(appointments.customerPhone, customer.customerPhone), eq(appointments.customerEmail, customer.customerEmail)),
  )
}

/**
 * After the hold is written, for the whole booking's fee. QPay's callback
 * names `appointmentId`, the booking's first row. If QPay won't issue, the hold is removed again.
 * If QPay issued but the invoice could not be saved, it is cancelled first:
 * a payable invoice with no hold behind it would take money for nothing.
 */
async function issueFeeInvoice(appointmentId: string, bookingNo: string, fee: number) {
  let invoice
  try {
    invoice = await getQpayProvider().createInvoice({
      orderNo: bookingNo,
      amount: fee,
      description: `Three33 ${bookingNo}`,
      callbackUrl: feeCallbackUrl(appointmentId),
    })
  } catch (error) {
    console.error(`QPay fee invoice failed for ${bookingNo}`, error)
    await releaseHold(bookingNo)
    throw qpayUnavailable()
  }

  const payload = { qrText: invoice.qrText, qrImage: invoice.qrImage, shortUrl: invoice.shortUrl, links: invoice.links }
  try {
    await db
      .update(appointments)
      .set({ qpayInvoiceId: invoice.invoiceId, invoicePayload: payload })
      .where(eq(appointments.bookingNo, bookingNo))
  } catch (error) {
    console.error(`Saving QPay fee invoice ${invoice.invoiceId} for ${bookingNo} failed`, error)
    try {
      await getQpayProvider().cancelInvoice(invoice.invoiceId)
    } catch (cancelError) {
      console.error(`Orphaned QPay fee invoice ${invoice.invoiceId} for ${bookingNo}`, cancelError)
    }
    await releaseHold(bookingNo)
    throw qpayUnavailable()
  }
  return payload
}

/** Every time in the booking, only while still pending: a hold confirmed meanwhile is never removed. */
async function releaseHold(bookingNo: string): Promise<void> {
  await db.delete(appointments).where(and(eq(appointments.bookingNo, bookingNo), eq(appointments.status, 'pending')))
}

const qpayUnavailable = () => new ApiError(502, 'QPAY_UNAVAILABLE', 'Payment could not be started; please try again')

/** Signed per appointment, so the public callback can't be pointed at others. */
export const feeCallbackSubject = (appointmentId: string) => `booking-fee:${appointmentId}`

function feeCallbackUrl(appointmentId: string): string {
  const url = new URL('/api/v1/public/qpay/booking-fee', env.APP_URL)
  url.searchParams.set('appointment', appointmentId)
  url.searchParams.set('t', signCallbackToken(feeCallbackSubject(appointmentId), env.QPAY_CALLBACK_SECRET))
  return url.toString()
}
