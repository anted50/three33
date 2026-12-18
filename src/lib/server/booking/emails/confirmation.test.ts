import { describe, expect, it } from 'vitest'
import type { Appointment } from '~/db/schema'
import { confirmationEmail } from './confirmation'

describe('booking confirmation email', () => {
  // A range like "10:00 – 10:45" reads as a window to arrive in, so the
  // email gives the start alone and asks the customer to come early.
  it('gives the start time and the arrival note, never an end time', () => {
    const appointment = {
      bookingNo: 'B123',
      serviceName: 'Үс засалт',
      customerName: 'Бат',
      startsAt: new Date('2030-01-04T02:00:00Z'),
      endsAt: new Date('2030-01-04T02:45:00Z'),
      bookingFee: 1_000_000, // мөнгө: 10,000₮
    } as Appointment
    const { rows } = confirmationEmail([appointment], 'a@b.c')
    expect(rows).toContainEqual(['Цаг', '2030.01.04 Баасан (Friday) 10:00'])
    expect(rows).toContainEqual(['Ирэх', '10 минутын өмнө'])
    expect(rows.flat().join(' ')).not.toContain('10:45')
  })

  // The booking page does not dwell on refunds; the receipt says it in writing.
  it('tells a paid booking that the fee is not refunded', () => {
    const appointment = {
      bookingNo: 'B123',
      serviceName: 'Үс засалт',
      customerName: 'Бат',
      startsAt: new Date('2030-01-04T02:00:00Z'),
      endsAt: new Date('2030-01-04T02:45:00Z'),
      bookingFee: 1_000_000, // мөнгө: 10,000₮
    } as Appointment
    expect(confirmationEmail([appointment], 'a@b.c').footnote).toMatch(/^Урьдчилгаа буцаагдахгүй\. /)
    expect(confirmationEmail([{ ...appointment, bookingFee: 0 }], 'a@b.c').footnote).not.toContain('буцаагдахгүй')
  })

  it('says where to come and the number to call', () => {
    const appointment = {
      bookingNo: 'B123',
      serviceName: 'Үс засалт',
      customerName: 'Бат',
      startsAt: new Date('2030-01-04T02:00:00Z'),
      endsAt: new Date('2030-01-04T02:45:00Z'),
      bookingFee: 0, // An admin-entered booking: no fee row.
    } as Appointment
    const email = confirmationEmail([appointment], 'a@b.c')
    expect(email.rows).toContainEqual(['Хаяг', 'UB Central Residence, 1 давхар, Сүхбаатар дүүрэг, 3-р хороо'])
    expect(email.rows.map(([label]) => label)).not.toContain('Урьдчилгаа төлсөн')
    expect(email.footnote).toContain('9980 8503')
  })

  it('lists every time of a booking made together, and the fees paid for them all', () => {
    const haircut = {
      bookingNo: 'B123',
      serviceName: 'Үс засалт',
      customerName: 'Бат',
      startsAt: new Date('2030-01-04T02:00:00Z'),
      endsAt: new Date('2030-01-04T02:45:00Z'),
      bookingFee: 1_000_000,
    } as Appointment
    const later = { ...haircut, startsAt: new Date('2030-01-04T02:45:00Z'), endsAt: new Date('2030-01-04T03:30:00Z') }
    const email = confirmationEmail([later, haircut], 'a@b.c')
    expect(email.rows).toContainEqual(['1. Үс засалт', '2030.01.04 Баасан (Friday) 10:00'])
    expect(email.rows).toContainEqual(['2. Үс засалт', '2030.01.04 Баасан (Friday) 10:45'])
    expect(email.rows).toContainEqual(['Урьдчилгаа төлсөн', '20,000₮'])
    expect(email.subject).toContain('(+1)')
  })
})
