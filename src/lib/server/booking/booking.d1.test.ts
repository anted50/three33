import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '~/db'
import { appointments, availability, settings } from '~/db/schema'
import { apiErrorFromDb } from '../api/db-errors'
import { QpayError } from '../payments/qpay/client'

/**
 * Booking on a real local D1: one barber, his services and open windows,
 * customers holding a time and paying the fee, and the admin moving or
 * cancelling bookings. QPay and the email are faked; what is under test is
 * what the database ends up holding, races included.
 */

const qpay = {
  name: 'qpay',
  createInvoice: vi.fn(async () => ({ invoiceId: `INV-${crypto.randomUUID()}`, qrText: 'qr', qrImage: '', shortUrl: null, links: [] })),
  checkInvoice: vi.fn(),
  cancelInvoice: vi.fn(async () => {}),
}
vi.mock('../payments/qpay', () => ({ getQpayProvider: () => qpay }))
const sendConfirmation = vi.fn(async () => 'sent' as const)
vi.mock('./emails/confirmation', () => ({ sendConfirmation }))
const sendRescheduled = vi.fn(async () => 'sent' as const)
const sendCancelled = vi.fn(async () => 'sent' as const)
vi.mock('./emails/changes', () => ({ sendRescheduled, sendCancelled }))
const notifyAdmins = vi.fn(async () => ({ sent: 1, failed: 0 }))
vi.mock('../push/notify', () => ({ notifyAdmins }))

const { saveBookingFee, saveHoldMinutes, saveSlotStep } = await import('../settings')
const { createService, updateService } = await import('./services')
const { applySchedule, deleteWindow, getSchedule } = await import('./schedule')
const { bookingOptions, availableSlots } = await import('./public')
const { createBooking } = await import('./book')
const { checkBookingFee } = await import('./fee')
const { bookingStatus } = await import('./status')
const { listAppointments, reschedule, cancel, resendConfirmation, createAdminBooking } = await import('./appointments')
const { sweepBooking } = await import('./sweep')
const { sendReminders } = await import('./notifications')
const { saveReminderMinutes } = await import('../settings')

const rejection = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error('expected a rejection')
    },
    (e: unknown) => e,
  )

/** 2030-01-<day> at hh:mm Ulaanbaatar time, as an ISO string. */
const at = (day: number, hhmm: string) => new Date(`2030-01-${String(day).padStart(2, '0')}T${hhmm}:00+08:00`).toISOString()

let phoneSeq = 10_000_000
const customer = () => {
  const n = phoneSeq++
  return { customerName: `Customer ${n}`, customerPhone: String(n), customerEmail: `c${n}@example.com` }
}

/** Books and pays: a confirmed booking. */
async function confirmedBooking(serviceId: string, startsAt: string) {
  const held = await createBooking({ items: [{ serviceId, startsAt }], ...customer() })
  const [row] = await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))
  qpay.checkInvoice.mockResolvedValueOnce({ outcome: 'paid', paidAmount: row!.bookingFee, providerPaymentId: `PAY-${row!.id}`, raw: {} })
  await checkBookingFee(row!.bookingNo)
  return { ...held, id: row!.id }
}

let haircut: { id: string }

beforeEach(() => {
  qpay.checkInvoice.mockReset()
  qpay.cancelInvoice.mockClear()
  sendConfirmation.mockClear()
  sendRescheduled.mockClear()
  sendCancelled.mockClear()
  notifyAdmins.mockClear()
})

describe('setup by the barber', () => {
  it('refuses online booking until a booking fee is set', async () => {
    haircut = await createService({ name: 'Haircut', durationMinutes: 45, price: 3_500_000 })
    await applySchedule({ entries: [{ from: '2030-01-01', to: '2030-01-31', start: '10:00', end: '18:00' }] })

    expect((await bookingOptions()).bookingFee).toBeNull()
    expect(await rejection(createBooking({ items: [{ serviceId: haircut.id, startsAt: at(2, '10:00') }], ...customer() }))).toMatchObject({
      code: 'BOOKING_OFF',
    })

    await saveBookingFee(1_000_000)
    const options = await bookingOptions()
    expect(options.bookingFee).toBe(1_000_000)
    expect(options.services).toEqual([expect.objectContaining({ name: 'Haircut', durationMinutes: 45, price: 3_500_000 })])
  })

  it('applies a long schedule: more windows than one D1 statement may bind', async () => {
    // Goal: D1 caps a statement at 100 bound parameters; 60 windows of three
    // each must still land, split across statements in one batch.
    const days = await applySchedule({ entries: [{ from: '2031-01-01', to: '2031-03-01', start: '10:00', end: '18:00' }] })
    expect(days).toHaveLength(60)
    expect(days.every((day) => day.windows.length === 1)).toBe(true)
  })

  it('refuses one change that touches more than 93 days in all', async () => {
    // Goal: the bound is on the whole request, not each entry — two entries
    // a year apart are 120 days of rewriting.
    const error = await rejection(
      applySchedule({
        entries: [
          { from: '2032-01-01', to: '2032-03-01', start: '10:00', end: '18:00' },
          { from: '2033-01-01', to: '2033-03-01', start: '10:00', end: '18:00' },
        ],
      }),
    )
    expect(error).toMatchObject({ status: 400 })
  })

  it('replaces a day as a whole; windows never overlap', async () => {
    await applySchedule({
      entries: [
        { from: '2030-01-20', to: '2030-01-20', start: '09:00', end: '12:00' },
        { from: '2030-01-20', to: '2030-01-20', start: '20:00', end: '24:00' },
      ],
    })
    const [day] = await getSchedule('2030-01-20', '2030-01-20')
    expect(day!.windows).toHaveLength(2)

    await applySchedule({ entries: [{ from: '2030-01-20', to: '2030-01-20', closed: true }] })
    const [closed] = await getSchedule('2030-01-20', '2030-01-20')
    expect(closed!.windows).toHaveLength(0)

    const [jan21] = await getSchedule('2030-01-21', '2030-01-21')
    await deleteWindow(jan21!.windows[0]!.id)
    expect((await getSchedule('2030-01-21', '2030-01-21'))[0]!.windows).toHaveLength(0)

    // The trigger backs up the plan's own overlap check.
    const error = await rejection(
      db
        .insert(availability)
        .values({ startsAt: new Date(at(22, '12:00')), endsAt: new Date(at(22, '13:00')) })
        .then((r) => r),
    )
    expect(apiErrorFromDb(error)).toMatchObject({ code: 'WINDOW_OVERLAP' })
  })
})

describe('a customer booking', () => {
  it('offers start times on the gap admin chose', async () => {
    await saveSlotStep(45)
    try {
      const { days } = await availableSlots({ serviceId: haircut.id, from: '2030-01-26', days: 1 })
      expect(days[0]!.slots.slice(0, 3).map((slot) => slot.toISOString())).toEqual([at(26, '10:00'), at(26, '10:45'), at(26, '11:30')])
    } finally {
      await saveSlotStep(15)
    }
  })

  it('gives a new hold the payment time admin chose; a waiting hold keeps its own', async () => {
    await saveHoldMinutes(5)
    try {
      const before = Date.now()
      const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(25, '10:00') }], ...customer() })
      const length = new Date(held.expiresAt).getTime() - before
      expect(length).toBeGreaterThan(4.9 * 60_000)
      expect(length).toBeLessThanOrEqual(5 * 60_000 + 2000)

      await saveHoldMinutes(30)
      const status = await bookingStatus(held.bookingNo, held.token)
      expect(status.expiresAt).toEqual(held.expiresAt)
      expect(status.heldAt).toBeInstanceOf(Date)
    } finally {
      await saveHoldMinutes(15)
    }
  })

  it('only offers times inside open windows, around existing bookings', async () => {
    await confirmedBooking(haircut.id, at(3, '11:00'))
    const { days } = await availableSlots({ serviceId: haircut.id, from: '2030-01-03', days: 1 })
    const slots = days[0]!.slots.map((d) => d.toISOString())
    expect(slots[0]).toBe(at(3, '10:00'))
    expect(slots).not.toContain(at(3, '10:30')) // would run into 11:00
    expect(slots).toContain(at(3, '11:45'))
    expect(slots.at(-1)).toBe(at(3, '17:15')) // 45 minutes still fit before 18:00

    const closed = await availableSlots({ serviceId: haircut.id, from: '2030-02-01', days: 1 })
    expect(closed.days[0]!.slots).toEqual([])
  })

  it('holds the time, then confirms it when the fee is paid — once, with one email', async () => {
    const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(4, '10:00') }], ...customer() })
    expect(held.invoice.qrText).toBe('qr')
    expect((await bookingStatus(held.bookingNo, held.token)).state).toBe('holding')

    const [row] = await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))
    qpay.checkInvoice.mockResolvedValue({ outcome: 'paid', paidAmount: 1_000_000, providerPaymentId: `PAY-${row!.id}`, raw: {} })
    await Promise.all([checkBookingFee(row!.bookingNo), checkBookingFee(row!.bookingNo)])

    const status = await bookingStatus(held.bookingNo, held.token)
    expect(status).toMatchObject({ state: 'confirmed', feePaid: true, items: [{ service: 'Haircut' }] })
    expect(sendConfirmation).toHaveBeenCalledTimes(1)
    expect(await rejection(bookingStatus(held.bookingNo, 'wrong-token-1234'))).toMatchObject({ code: 'NOT_BOOKED' })
  })

  it('refuses times outside the windows, and a second unpaid hold', async () => {
    expect(await rejection(createBooking({ items: [{ serviceId: haircut.id, startsAt: at(5, '17:30') }], ...customer() }))).toMatchObject({
      code: 'NOT_AVAILABLE',
    })
    const someone = customer()
    await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(5, '10:00') }], ...someone })
    expect(await rejection(createBooking({ items: [{ serviceId: haircut.id, startsAt: at(5, '14:00') }], ...someone }))).toMatchObject({
      code: 'HOLD_EXISTS',
    })
  })

  it('one customer racing two holds from two tabs: one is kept, the other hears HOLD_EXISTS', async () => {
    // Goal: the one-hold-per-customer rule holds under a race, not just
    // sequentially. Both requests pass the read-time check; the batch guard
    // must stop the second.
    const someone = customer()
    const results = await Promise.allSettled([
      createBooking({ items: [{ serviceId: haircut.id, startsAt: at(7, '10:00') }], ...someone }),
      createBooking({ items: [{ serviceId: haircut.id, startsAt: at(7, '14:00') }], ...someone }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(lost.reason).toMatchObject({ code: 'HOLD_EXISTS' })
  })

  it('two customers racing for one time: one holds it, the other hears TIME_TAKEN', async () => {
    const results = await Promise.allSettled([
      createBooking({ items: [{ serviceId: haircut.id, startsAt: at(6, '12:00') }], ...customer() }),
      createBooking({ items: [{ serviceId: haircut.id, startsAt: at(6, '12:15') }], ...customer() }),
    ])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const lost = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
    expect(apiErrorFromDb(lost.reason)).toMatchObject({ code: 'TIME_TAKEN' })
  })

  it('an inactive service cannot be booked', async () => {
    const beard = await createService({ name: 'Beard trim', durationMinutes: 20 })
    await updateService(beard.id, { isActive: false })
    expect(await rejection(createBooking({ items: [{ serviceId: beard.id, startsAt: at(7, '10:00') }], ...customer() }))).toMatchObject({
      code: 'NOT_FOUND',
    })
  })

  it('removes the hold again when QPay will not issue the invoice', async () => {
    qpay.createInvoice.mockRejectedValueOnce(new Error('QPay down'))
    expect(await rejection(createBooking({ items: [{ serviceId: haircut.id, startsAt: at(8, '10:00') }], ...customer() }))).toMatchObject({
      code: 'QPAY_UNAVAILABLE',
    })
    const left = await db.select().from(appointments).where(eq(appointments.startsAt, new Date(at(8, '10:00'))))
    expect(left).toHaveLength(0)
  })
})

describe('a cart of times', () => {
  it('holds every time under one number and one invoice for all the fees; one payment confirms them all', async () => {
    const held = await createBooking({
      items: [
        { serviceId: haircut.id, startsAt: at(16, '14:00') },
        { serviceId: haircut.id, startsAt: at(15, '10:00') },
      ],
      ...customer(),
    })
    expect(held.bookingFee).toBe(2_000_000)
    expect(held.items.map((item) => item.startsAt.toISOString())).toEqual([at(15, '10:00'), at(16, '14:00')])
    expect(qpay.createInvoice).toHaveBeenLastCalledWith(expect.objectContaining({ amount: 2_000_000 }))

    const rows = await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))
    expect(rows).toHaveLength(2)
    expect(rows.every((row) => row.bookingFee === 1_000_000 && row.status === 'pending')).toBe(true)
    expect(new Set(rows.map((row) => row.qpayInvoiceId)).size).toBe(1)

    const status = await bookingStatus(held.bookingNo, held.token)
    expect(status).toMatchObject({ state: 'holding', bookingFee: 2_000_000 })
    expect(status.items).toHaveLength(2)

    qpay.checkInvoice.mockResolvedValue({ outcome: 'paid', paidAmount: 2_000_000, providerPaymentId: 'PAY-cart', raw: {} })
    await Promise.all([checkBookingFee(held.bookingNo), checkBookingFee(held.bookingNo)])
    expect(qpay.checkInvoice).toHaveBeenCalledWith(rows[0]!.qpayInvoiceId, 2_000_000)
    const paid = await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))
    expect(paid.every((row) => row.status === 'booked' && row.qpayPaymentId === 'PAY-cart')).toBe(true)
    expect(sendConfirmation).toHaveBeenCalledTimes(1)
    expect(sendConfirmation).toHaveBeenCalledWith(held.bookingNo)
    expect(notifyAdmins).toHaveBeenCalledTimes(1)

    // The admin cancels one time: the booking still stands with the other.
    await cancel(paid.find((row) => row.startsAt.toISOString() === at(15, '10:00'))!.id)
    const after = await bookingStatus(held.bookingNo, held.token)
    expect(after.state).toBe('confirmed')
    expect(after.items.map((item) => item.startsAt.toISOString())).toEqual([at(16, '14:00')])
  })

  it('refuses times that overlap each other, and names a taken time without holding the rest', async () => {
    expect(
      await rejection(
        createBooking({
          items: [
            { serviceId: haircut.id, startsAt: at(17, '10:00') },
            { serviceId: haircut.id, startsAt: at(17, '10:30') },
          ],
          ...customer(),
        }),
      ),
    ).toMatchObject({ code: 'BAD_REQUEST' })

    await confirmedBooking(haircut.id, at(17, '12:00'))
    const someone = customer()
    expect(
      await rejection(
        createBooking({
          items: [
            { serviceId: haircut.id, startsAt: at(17, '10:00') },
            { serviceId: haircut.id, startsAt: at(17, '12:15') },
          ],
          ...someone,
        }),
      ),
    ).toMatchObject({ code: 'TIME_TAKEN', details: { startsAt: [new Date(at(17, '12:15'))] } })
    expect(await db.select().from(appointments).where(eq(appointments.customerPhone, someone.customerPhone))).toHaveLength(0)
  })

  it('the sweep lets the whole unpaid cart go at once', async () => {
    const held = await createBooking({
      items: [
        { serviceId: haircut.id, startsAt: at(18, '10:00') },
        { serviceId: haircut.id, startsAt: at(18, '11:00') },
      ],
      ...customer(),
    })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, held.bookingNo))
    qpay.checkInvoice.mockResolvedValue({ outcome: 'unpaid', paidAmount: 0, providerPaymentId: null, raw: {} })
    const tally = await sweepBooking()
    expect(tally).toMatchObject({ holdsDeleted: 1, errors: 0 })
    expect(qpay.cancelInvoice).toHaveBeenCalledTimes(1)
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))).toHaveLength(0)
  })
})

describe('the admin', () => {
  it('sees bookings, not unpaid holds', async () => {
    await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(9, '10:00') }], ...customer() })
    const confirmed = await confirmedBooking(haircut.id, at(9, '12:00'))
    const listed = await listAppointments({ from: '2030-01-09', to: '2030-01-09' })
    expect(listed.map((a) => a.id)).toEqual([confirmed.id])
    expect(listed[0]).not.toHaveProperty('accessTokenHash')
  })

  it('reschedules to any free time, keeping the length; never onto another booking', async () => {
    const a = await confirmedBooking(haircut.id, at(10, '10:00'))
    await confirmedBooking(haircut.id, at(10, '14:00'))

    const moved = await reschedule(a.id, { startsAt: at(10, '19:00') }) // outside the window: the admin may
    expect(moved.startsAt.toISOString()).toBe(at(10, '19:00'))
    expect(moved.endsAt.toISOString()).toBe(at(10, '19:45'))
    expect(apiErrorFromDb(await rejection(reschedule(a.id, { startsAt: at(10, '14:30') })))).toMatchObject({ code: 'TIME_TAKEN' })

    // The customer is told the new time, with the old one for reference.
    expect(sendRescheduled).toHaveBeenCalledTimes(1)
    expect(sendRescheduled).toHaveBeenCalledWith(a.id, { startsAt: new Date(at(10, '10:00')) })
    expect(await resendConfirmation(a.id)).toEqual({ outcome: 'sent' })
  })

  it('cancels, which frees the time for someone else', async () => {
    const a = await confirmedBooking(haircut.id, at(11, '10:00'))
    const cancelled = await cancel(a.id)
    expect(cancelled.status).toBe('cancelled')
    expect(cancelled.paidAt).not.toBeNull() // the fee is kept
    expect(sendCancelled).toHaveBeenCalledWith(a.id)
    expect(await rejection(cancel(a.id))).toMatchObject({ code: 'NOT_BOOKED' })
    await confirmedBooking(haircut.id, at(11, '10:00'))
  })

  it('enters a phone booking: booked at once, no fee, any time, and it blocks the slot', async () => {
    const phoneBooking = await createAdminBooking({
      serviceId: haircut.id,
      startsAt: at(13, '19:00'), // outside the window — the admin may
      customerName: 'Phone customer',
      customerPhone: '99001122',
    })
    expect(phoneBooking).toMatchObject({ source: 'admin', status: 'booked', bookingFee: 0, customerEmail: null, paidAt: null })
    expect(sendConfirmation).not.toHaveBeenCalled() // no email to send to

    const walkIn = await createAdminBooking({
      serviceId: haircut.id,
      startsAt: at(13, '10:00'),
      customerName: 'Walk-in',
      customerPhone: '99001133',
      customerEmail: 'walkin@example.com',
    })
    expect(sendConfirmation).toHaveBeenCalledWith(walkIn.bookingNo)

    // It takes the time from online booking like any other booking.
    expect(await rejection(createBooking({ items: [{ serviceId: haircut.id, startsAt: at(13, '10:15') }], ...customer() }))).toMatchObject({
      code: 'TIME_TAKEN',
      details: { startsAt: [new Date(at(13, '10:15'))] },
    })
    expect(apiErrorFromDb(await rejection(createAdminBooking({ serviceId: haircut.id, startsAt: at(13, '10:30'), customerName: 'X', customerPhone: '99001144' })))).toMatchObject({
      code: 'TIME_TAKEN',
    })
  })

  it('the database keeps the two kinds honest', async () => {
    const base = {
      serviceName: 'Haircut',
      durationMinutes: 45,
      startsAt: new Date(at(14, '10:00')),
      endsAt: new Date(at(14, '10:45')),
      customerName: 'x',
      customerPhone: '99000000',
      accessTokenHash: 'h',
    }
    // An online booking needs a fee, an email, and payment to be booked.
    const noEmail = await rejection(db.insert(appointments).values({ ...base, bookingNo: 'BK-T1', source: 'online', status: 'pending', bookingFee: 100, expiresAt: new Date() }).then((r) => r))
    expect(apiErrorFromDb(noEmail)).toMatchObject({ code: 'INVALID' })
    const unpaid = await rejection(db.insert(appointments).values({ ...base, bookingNo: 'BK-T2', source: 'online', status: 'booked', bookingFee: 100, customerEmail: 'a@b.c' }).then((r) => r))
    expect(apiErrorFromDb(unpaid)).toMatchObject({ code: 'INVALID' })
    // An admin booking never carries a fee.
    const charged = await rejection(db.insert(appointments).values({ ...base, bookingNo: 'BK-T3', source: 'admin', status: 'booked', bookingFee: 100 }).then((r) => r))
    expect(apiErrorFromDb(charged)).toMatchObject({ code: 'INVALID' })
  })
})

describe('the sweep', () => {
  it('deletes an unpaid hold past its time (cancelling the invoice), and confirms a late payment', async () => {
    const unpaid = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(12, '10:00') }], ...customer() })
    const latePaid = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(12, '12:00') }], ...customer() })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.status, 'pending'))

    const [paidRow] = await db.select().from(appointments).where(eq(appointments.bookingNo, latePaid.bookingNo))
    qpay.checkInvoice.mockImplementation(async (invoiceId: string) =>
      invoiceId === paidRow!.qpayInvoiceId
        ? { outcome: 'paid', paidAmount: 1_000_000, providerPaymentId: `PAY-${paidRow!.id}`, raw: {} }
        : { outcome: 'unpaid', paidAmount: 0, providerPaymentId: null, raw: {} },
    )

    const tally = await sweepBooking()
    expect(tally.holdsConfirmed).toBeGreaterThanOrEqual(1)
    expect(tally.errors).toBe(0)
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, unpaid.bookingNo))).toHaveLength(0)
    expect((await bookingStatus(latePaid.bookingNo, latePaid.token)).state).toBe('confirmed')
    expect(qpay.cancelInvoice).toHaveBeenCalled()
  })

  const unpaidAnswer = { outcome: 'unpaid', paidAmount: 0, providerPaymentId: null, raw: {} }

  it('frees an expired hold\'s slot when someone next lists free times, with no job run', async () => {
    const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(27, '10:00') }], ...customer() })
    const daySlots = async () => (await availableSlots({ serviceId: haircut.id, from: '2030-01-27', days: 1 })).days[0]!.slots.map((s) => s.toISOString())
    expect(await daySlots()).not.toContain(at(27, '10:00'))

    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, held.bookingNo))
    qpay.checkInvoice.mockResolvedValue(unpaidAnswer)
    expect(await daySlots()).toContain(at(27, '10:00'))
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))).toHaveLength(0)
    expect(qpay.cancelInvoice).toHaveBeenCalled()
  })

  it('lets someone book a time whose hold just expired', async () => {
    const first = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(28, '10:00') }], ...customer() })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, first.bookingNo))
    qpay.checkInvoice.mockResolvedValue(unpaidAnswer)

    const second = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(28, '10:00') }], ...customer() })
    expect(second.bookingNo).not.toBe(first.bookingNo)
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, first.bookingNo))).toHaveLength(0)
  })

  it('deletes a hold whose invoice QPay no longer has: nothing could be paid against it', async () => {
    const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(30, '10:00') }], ...customer() })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, held.bookingNo))
    qpay.checkInvoice.mockResolvedValue(unpaidAnswer)
    qpay.cancelInvoice.mockRejectedValueOnce(new QpayError('not found', 422, 'INVOICE_NOTFOUND'))

    expect(await sweepBooking()).toMatchObject({ holdsDeleted: 1, holdsKept: 0 })
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))).toHaveLength(0)
  })

  it('does not ask QPay about a kept hold on every request, only once a minute', async () => {
    const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(30, '14:00') }], ...customer() })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, held.bookingNo))
    // Part of the fee arrived: the sweep keeps the hold for a person to sort out.
    qpay.checkInvoice.mockResolvedValue({ outcome: 'underpaid', paidAmount: 100, providerPaymentId: null, raw: {} })

    const list = () => availableSlots({ serviceId: haircut.id, from: '2030-01-30', days: 1 })
    await list()
    expect(qpay.checkInvoice).toHaveBeenCalledTimes(1)
    await list()
    await list()
    expect(qpay.checkInvoice).toHaveBeenCalledTimes(1)
    expect(await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))).toHaveLength(1)

    // Leave nothing pending behind for later tests.
    await db.delete(appointments).where(eq(appointments.bookingNo, held.bookingNo))
  })

  it('stands aside while another sweep holds the lease, and keeps the hold', async () => {
    const held = await createBooking({ items: [{ serviceId: haircut.id, startsAt: at(29, '10:00') }], ...customer() })
    await db.update(appointments).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(appointments.bookingNo, held.bookingNo))
    qpay.checkInvoice.mockResolvedValue(unpaidAnswer)
    const lease = String(Date.now() + 60_000)
    await db.insert(settings).values({ key: 'booking_sweep_lease', value: lease }).onConflictDoUpdate({ target: settings.key, set: { value: lease } })

    try {
      expect(await sweepBooking()).toMatchObject({ skipped: true, holdsDeleted: 0 })
      expect(await db.select().from(appointments).where(eq(appointments.bookingNo, held.bookingNo))).toHaveLength(1)
    } finally {
      await db.update(settings).set({ value: '0' }).where(eq(settings.key, 'booking_sweep_lease'))
    }
    // The lease free again, the next sweep retires it.
    expect(await sweepBooking()).toMatchObject({ holdsDeleted: 1 })
  })
})

describe('notifying the barber', () => {
  it('announces a new online booking once, when its fee is paid', async () => {
    await confirmedBooking(haircut.id, at(27, '16:00'))
    await vi.waitFor(() => expect(notifyAdmins).toHaveBeenCalledTimes(1))
    expect(notifyAdmins).toHaveBeenCalledWith(expect.objectContaining({ title: 'Шинэ захиалга', url: '/admin/bookings' }))
  })

  /** A booked admin appointment `minutes` from now (admin bookings may be any time). */
  const bookIn = (minutes: number) =>
    createAdminBooking({
      serviceId: haircut.id,
      startsAt: new Date(Math.ceil((Date.now() + minutes * 60_000) / 60_000) * 60_000).toISOString(),
      customerName: `Client in ${minutes}`,
      customerPhone: String(phoneSeq++),
    })

  it('reminds about the next client once, inside the lead time only, and again after a move', async () => {
    await saveReminderMinutes(15)
    const soon = await bookIn(10)
    const later = await bookIn(56) // after soon ends (45-minute haircut)
    const cancelledSoon = await bookIn(12 * 60) // well away from `soon`, then moved into range below
    await cancel(cancelledSoon.id)
    expect(notifyAdmins).not.toHaveBeenCalled() // admin bookings aren't announced

    expect(await sendReminders()).toEqual({ reminded: 1 })
    expect(notifyAdmins).toHaveBeenCalledWith(expect.objectContaining({ body: expect.stringContaining('Client in 10'), tag: `reminder-${soon.id}` }))
    expect(await sendReminders()).toEqual({ reminded: 0 })

    // 56 minutes out is inside a 60-minute lead.
    await saveReminderMinutes(60)
    expect(await sendReminders()).toEqual({ reminded: 1 })
    expect(notifyAdmins).toHaveBeenLastCalledWith(expect.objectContaining({ tag: `reminder-${later.id}` }))

    // Moved: a new time gets a new reminder. Later goes first, to make room.
    await cancel(later.id)
    await reschedule(soon.id, { startsAt: new Date(Math.ceil((Date.now() + 50 * 60_000) / 60_000) * 60_000).toISOString() })
    expect(await sendReminders()).toEqual({ reminded: 1 })
    expect(notifyAdmins).toHaveBeenCalledTimes(3)

    await saveReminderMinutes(15)
    await cancel(soon.id)
  })
})
