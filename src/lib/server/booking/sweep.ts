import { and, eq, isNull, lt, or, sql } from 'drizzle-orm'
import { db } from '~/db'
import { appointments, settings } from '~/db/schema'
import { assert } from '~/lib/assert'
import { getQpayProvider } from '../payments/qpay'
import { QpayError } from '../payments/qpay/client'
import { checkBookingFee } from './fee'

/**
 * The booking sweep: retires unpaid holds past expires_at. A hold is a whole
 * booking — every time one customer put in one cart shares its number and
 * invoice — so it is checked, cancelled and deleted as one.
 *
 * Unpaid holds are DELETED — "nothing a customer submits is kept unless
 * money arrives". QPay is asked one last time first (a last-second payment
 * still confirms the booking), and the invoice is cancelled before the row
 * goes, so a payment can never land with nothing to match it. If the cancel
 * fails, the hold stays for the next run.
 *
 * Two ways in:
 *   - sweepExpiredHoldsNow(), on demand, from the requests that care whether
 *     a slot is free: listing free times and creating a booking. So a slot
 *     frees up when someone next looks at it, with no clock needed — this is
 *     all staging and a local dev server have.
 *   - sweepBooking(), the job (POST /api/v1/jobs/booking-sweep, and
 *     production's 5-minute Cron Trigger as a backstop).
 *
 * Both take one lease first, so only one sweep runs at a time across every
 * isolate; and a hold is deleted only after QPay itself says it is unpaid.
 * Idempotent; one failure never stops the rest.
 */

/** Holds retired per job run. The next run takes the rest. */
const SWEEP_HOLDS_MAX = 200

/**
 * Holds retired per on-demand sweep: it runs inside a customer's request,
 * and each hold is a QPay round trip or two. Any left over wait for the next
 * request.
 */
const ON_DEMAND_HOLDS_MAX = 5

/**
 * A hold an on-demand sweep tried and had to keep (underpaid, QPay
 * unreachable) is tried again at most this often, so it can't put a QPay
 * round trip into every customer's request. The job retries regardless.
 */
const ON_DEMAND_RETRY_MS = 60_000

/** The lease row in `settings`; its value is the lease's expiry, epoch ms. */
const LEASE_KEY = 'booking_sweep_lease'

/** Longer than a sweep takes, so a crashed sweep's lease lapses on its own. */
const LEASE_MS = 60_000

type HoldOutcome = 'holdsConfirmed' | 'holdsDeleted' | 'holdsKept'
type Tally = Record<HoldOutcome | 'errors', number>

const emptyTally = (): Tally => ({ holdsConfirmed: 0, holdsDeleted: 0, holdsKept: 0, errors: 0 })

/** The job: up to SWEEP_HOLDS_MAX holds, or nothing if another sweep holds the lease. */
export async function sweepBooking(): Promise<Tally & { skipped?: true }> {
  const tally = await withLease(() => sweep(SWEEP_HOLDS_MAX, 0))
  return tally ?? { ...emptyTally(), skipped: true }
}

/**
 * On demand, before reading free times or taking a slot. Costs one indexed
 * query when no hold needs retiring — the usual case. Never throws: a failed
 * sweep must not stop a customer booking, and the hold simply waits.
 */
export async function sweepExpiredHoldsNow(): Promise<void> {
  try {
    if (!(await anyHoldToRetire(ON_DEMAND_RETRY_MS))) return
    await withLease(() => sweep(ON_DEMAND_HOLDS_MAX, ON_DEMAND_RETRY_MS))
  } catch (error) {
    console.error('booking sweep (on demand) failed', error)
  }
}

/**
 * Pending, past its deadline, and not tried in the last `retryAfterMs`
 * (retireHold's own QPay check stamps lastCheckedAt, so a kept hold waits).
 */
function holdToRetire(retryAfterMs: number) {
  assert(Number.isInteger(retryAfterMs) && retryAfterMs >= 0, 'a retry delay is whole milliseconds')
  const now = new Date()
  const expired = and(eq(appointments.status, 'pending'), lt(appointments.expiresAt, now))
  if (retryAfterMs === 0) return expired
  const notTriedLately = or(isNull(appointments.lastCheckedAt), lt(appointments.lastCheckedAt, new Date(now.getTime() - retryAfterMs)))
  return and(expired, notTriedLately)
}

async function anyHoldToRetire(retryAfterMs: number): Promise<boolean> {
  // Any one row will do: a booking's rows expire and are tried together.
  const [row] = await db.select({ id: appointments.id }).from(appointments).where(holdToRetire(retryAfterMs)).limit(1)
  return row !== undefined
}

async function sweep(max: number, retryAfterMs: number): Promise<Tally> {
  assert(Number.isInteger(max) && max > 0, 'a sweep retires a positive number of holds')
  const tally = emptyTally()
  // One entry per booking, not per time: its rows share number and invoice.
  const expired = await db
    .selectDistinct({ bookingNo: appointments.bookingNo, invoiceId: appointments.qpayInvoiceId })
    .from(appointments)
    .where(holdToRetire(retryAfterMs))
    .limit(max)
  assert(expired.length <= max, 'the sweep query is limited')

  for (const hold of expired) {
    try {
      tally[await retireHold(hold)]++
    } catch (error) {
      tally.errors++
      console.error(`booking sweep: hold ${hold.bookingNo}`, error)
    }
  }
  assert(
    tally.holdsConfirmed + tally.holdsDeleted + tally.holdsKept + tally.errors === expired.length,
    'every hold is counted once',
  )
  return tally
}

async function retireHold(hold: { bookingNo: string; invoiceId: string | null }): Promise<HoldOutcome> {
  if (hold.invoiceId) {
    // Last look, unthrottled: clear the poll throttle first.
    await db.update(appointments).set({ lastCheckedAt: null }).where(eq(appointments.bookingNo, hold.bookingNo))
    const checked = await checkBookingFee(hold.bookingNo)
    if (checked.status === 'booked') return 'holdsConfirmed'
    // A poll claimed the check first, so this sweep never heard QPay's answer.
    // Deleting now could delete a booking that poll is about to confirm.
    if (!checked.checked) return 'holdsKept'
    // Part of the fee arrived: deleting the hold would strand that money,
    // so it stays, for a person to confirm or refund.
    if (checked.outcome === 'underpaid') {
      console.error(`booking sweep: hold ${hold.bookingNo} is UNDERPAID — needs a human`)
      return 'holdsKept'
    }
    try {
      await getQpayProvider().cancelInvoice(hold.invoiceId)
    } catch (error) {
      // QPay has no such invoice: nothing can be paid against it, so there
      // is nothing left to cancel and the hold is safe to delete. Kept, it
      // would be retried forever.
      if (!(error instanceof QpayError && error.code === 'INVOICE_NOTFOUND')) {
        console.error(`booking sweep: cancel failed for invoice ${hold.invoiceId}; keeping the hold`, error)
        return 'holdsKept'
      }
      console.warn(`booking sweep: QPay has no invoice ${hold.invoiceId}; deleting the hold`)
    }
  }
  // The status guard means a hold confirmed a moment ago is never deleted.
  await db.delete(appointments).where(and(eq(appointments.bookingNo, hold.bookingNo), eq(appointments.status, 'pending')))
  return 'holdsDeleted'
}

/**
 * Runs `work` holding the sweep lease, or returns null without running it
 * when another sweep holds it. The lease is a settings row whose value is
 * its expiry: taken by one conditional write, so two isolates can't both
 * get it, and lapsing by itself if a sweep dies holding it.
 */
async function withLease<T>(work: () => Promise<T>): Promise<T | null> {
  const now = Date.now()
  const until = String(now + LEASE_MS)
  const taken = await db
    .insert(settings)
    .values({ key: LEASE_KEY, value: until })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value: until },
      setWhere: sql`cast(${settings.value} as integer) < ${now}`,
    })
    .returning({ key: settings.key })
  assert(taken.length <= 1, 'the lease is one row')
  if (taken.length === 0) return null

  try {
    return await work()
  } finally {
    // Release only our own lease: if this sweep outran LEASE_MS, another may hold it now.
    await db
      .update(settings)
      .set({ value: '0' })
      .where(and(eq(settings.key, LEASE_KEY), eq(settings.value, until)))
  }
}
