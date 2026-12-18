import { and, eq, gt, inArray, isNull, lte } from 'drizzle-orm'
import { db } from '~/db'
import { appointments } from '~/db/schema'
import { assert } from '~/lib/assert'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { formatDuration, localDateOf, shortDay, slotTime } from '~/lib/booking/calendar'
import { notifyAdmins } from '../push/notify'
import { loadReminderMinutes } from '../settings'

/**
 * What the barber hears about bookings, on the admin devices that turned
 * notifications on (push/notify.ts):
 *   - a new online booking, the moment its fee is paid (fee.ts);
 *   - the next client, a set number of minutes before they're due (the
 *     booking-reminders job, every 5 minutes on production).
 * Admin-entered bookings aren't announced: the admin made them.
 */

/** Bookings reminded about per run; more than this inside one lead time can't happen in one chair. */
const REMINDERS_MAX = 20

/** "11.30 Даваа 14:30" */
function whenOf(startsAt: Date): string {
  return `${shortDay(localDateOf(startsAt))} ${slotTime(startsAt)}`
}

/** Called once, after a fee confirms an online booking: one notice for all its times. */
export async function notifyNewBooking(bookingNo: string): Promise<void> {
  const rows = await db
    .select({ startsAt: appointments.startsAt, name: appointments.customerName, service: appointments.serviceName })
    .from(appointments)
    .where(eq(appointments.bookingNo, bookingNo))
    .orderBy(appointments.startsAt)
    .limit(BOOKING_ITEMS_MAX + 1)
  assert(rows.length <= BOOKING_ITEMS_MAX, 'a booking holds at most BOOKING_ITEMS_MAX times')
  const [first] = rows
  if (!first) return
  const times = rows.map((row) => `${whenOf(row.startsAt)} ${row.service}`).join(', ')
  await notifyAdmins({
    title: rows.length > 1 ? `Шинэ захиалга · ${rows.length} цаг` : 'Шинэ захиалга',
    body: `${first.name} · ${times}`,
    url: '/admin/bookings',
    tag: `booking-${bookingNo}`,
  })
}

/**
 * The job: every booked appointment starting within the next lead time and
 * not yet reminded about. Each is claimed (reminded_at set) before it is
 * sent, so overlapping runs can't announce it twice; a lost notification is
 * not retried, as a late "coming in 15 minutes" would be wrong.
 */
export async function sendReminders(now = new Date()) {
  const leadMinutes = await loadReminderMinutes()
  const horizon = new Date(now.getTime() + leadMinutes * 60_000)
  const due = and(
    eq(appointments.status, 'booked'),
    isNull(appointments.remindedAt),
    gt(appointments.startsAt, now),
    lte(appointments.startsAt, horizon),
  )
  const candidates = await db.select({ id: appointments.id }).from(appointments).where(due).orderBy(appointments.startsAt).limit(REMINDERS_MAX)
  if (candidates.length === 0) return { reminded: 0 }

  const claimed = await db
    .update(appointments)
    .set({ remindedAt: now })
    .where(and(due, inArray(appointments.id, candidates.map((c) => c.id))))
    .returning({
      id: appointments.id,
      startsAt: appointments.startsAt,
      name: appointments.customerName,
      service: appointments.serviceName,
      durationMinutes: appointments.durationMinutes,
    })
  assert(claimed.length <= candidates.length, 'only candidates are claimed')

  for (const row of claimed.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    const minutes = Math.max(1, Math.round((row.startsAt.getTime() - now.getTime()) / 60_000))
    await notifyAdmins({
      title: `Дараагийн үйлчлүүлэгч ${slotTime(row.startsAt)}-д`,
      body: `${row.name} · ${row.service} (${formatDuration(row.durationMinutes)}) · ${minutes} минутын дараа`,
      url: '/admin/bookings',
      tag: `reminder-${row.id}`,
    })
  }
  return { reminded: claimed.length }
}
