import { SHOP } from './shop'

/**
 * "Add to calendar": an .ics file, one event per booked time. Every calendar app on a phone
 * opens it, which no single "add to Google Calendar" link can claim.
 */

/** 20261029T063000Z — iCalendar's UTC form. */
function icsInstant(instant: string): string {
  return new Date(instant).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/** Commas, semicolons and backslashes are syntax in iCalendar text. */
function icsText(text: string): string {
  return text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
}

/** One event per time booked: a cart of two haircuts is two entries in the calendar. */
export function bookingIcs(
  booking: { bookingNo: string; items: { service: string; startsAt: string; endsAt: string }[] },
  now = new Date(),
): string {
  const events = booking.items.flatMap((item, index) => [
    'BEGIN:VEVENT',
    // Unique per time, and the same on a second download, so a calendar updates rather than duplicates.
    `UID:${booking.bookingNo}-${index + 1}@three33barber`,
    `DTSTAMP:${icsInstant(now.toISOString())}`,
    `DTSTART:${icsInstant(item.startsAt)}`,
    `DTEND:${icsInstant(item.endsAt)}`,
    `SUMMARY:${icsText(`${SHOP.name} — ${item.service}`)}`,
    `LOCATION:${icsText(`${SHOP.address}, ${SHOP.district}`)}`,
    `DESCRIPTION:${icsText(`Захиалга № ${booking.bookingNo}. Өөрчлөх бол ${SHOP.phone}.`)}`,
    'END:VEVENT',
  ])
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Three33 Barber//Booking//MN', ...events, 'END:VCALENDAR'].join('\r\n')
}

/** Hands the file to the browser, which offers it to the calendar app. */
export function downloadIcs(filename: string, ics: string): void {
  const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
