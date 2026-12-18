import { useEffect, useRef, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import type { ErrorComponentProps } from '@tanstack/react-router'
import { BookingApiError } from '~/lib/booking/api'
import { adminBookingApi, ubInstant } from '~/lib/booking/admin-api'
import type { AdminService, Appointment, ScheduleDay } from '~/lib/booking/admin-api'
import { dayTitle, formatDuration, localDateOf, slotTime, todayUb } from '~/lib/booking/calendar'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { newOnlineBookings } from '~/lib/admin-refresh'
import { cn } from '~/lib/utils'
import { COLS, MUTED, STAT_LABEL } from '~/components/admin-bits'
import { Alert } from '~/components/ui/alert'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { NativeSelect } from '~/components/ui/native-select'
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  dialogFormClass,
} from '~/components/ui/dialog'

/** Pieces the admin booking pages share: the add/reschedule dialogs and labels. */

/**
 * Segmented filter (Өнөөдөр / 7 хоног / 30 хоног, statuses, Нээх / Хаах).
 * 34px inside the 1px frame makes 36px: level with the small button and the
 * date fields beside it. Phones: the segments share the full width and wrap
 * their words, so the longest set ("Төлбөр хүлээж буй") fits instead of
 * running off the edge.
 */
export const segClass = 'inline-flex self-end overflow-hidden rounded-md border border-border max-sm:flex max-sm:w-full'
export const segButtonClass =
  'h-8.5 border-r border-border bg-background px-3 text-xs whitespace-nowrap text-ink-soft last:border-r-0 data-[active=true]:bg-ink data-[active=true]:font-semibold data-[active=true]:text-white max-sm:h-auto max-sm:min-h-8.5 max-sm:flex-1 max-sm:basis-0 max-sm:px-2 max-sm:py-1.5 max-sm:leading-tight max-sm:whitespace-normal'

/** A card that is a side panel: no margin (its grid or stack spaces it). */
export const sidePanelClass = 'p-(--gutter)'
/** The panel's title row, with a badge or the segmented control on the right. */
export const sideHeadClass = 'mb-4 flex items-center justify-between gap-3'

/**
 * A message in a side panel. In a padded card it lines up with the card's own
 * padding; in an unpadded one it takes the gutter itself.
 */
export const sideAlertClass = 'mx-(--gutter) my-2'
export const sideOkClass = 'mx-(--gutter) my-2 text-sm text-ok'
export const sidePaddedAlertClass = 'mx-0 my-2'
export const sidePaddedOkClass = 'mx-0 my-2 text-sm text-ok'

/** A card's stack of full-width actions, ruled off from what is above them. */
export const sideActionsClass = 'flex flex-col gap-2 border-t border-border px-(--gutter) pt-4 pb-(--gutter)'
/** 42px: the side panels' buttons are a little shorter than the page's 48px. */
export const sideButtonClass = 'min-h-10.5'

/** Save/cancel buttons side by side. */
export const actionsClass = 'mt-2.5 flex flex-wrap gap-2'

export const APPOINTMENT_LABEL = { booked: 'Баталгаажсан', cancelled: 'Цуцалсан', pending: 'Төлбөр хүлээж буй' } as const
const APPOINTMENT_TONE = { booked: 'ok', cancelled: 'muted', pending: 'warn' } as const

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const PHONE_DIGITS = /^\d{8}$/

export function AppointmentBadge({ status }: { status: Appointment['status'] }) {
  return (
    <Badge tone={APPOINTMENT_TONE[status]} className="text-center tabular-nums">
      {APPOINTMENT_LABEL[status]}
    </Badge>
  )
}

export function SourceBadge({ source }: { source: Appointment['source'] }) {
  return (
    <Badge tone={source === 'online' ? 'info' : undefined} className="text-center tabular-nums">
      {source === 'online' ? 'Онлайн' : 'Гараар'}
    </Badge>
  )
}

/** Turns API failures into the sentence an admin needs. */
export function bookingErrorText(err: unknown): string {
  if (err instanceof BookingApiError) {
    if (err.code === 'NETWORK') return 'Холболт тасарлаа. Интернэтээ шалгаад дахин оролдоно уу.'
    if (err.status === 401) return 'Нэвтрэх хугацаа дууссан. Дахин нэвтэрнэ үү.'
    if (err.code === 'TIME_TAKEN') return 'Энэ цаг өөр захиалгатай давхцаж байна.'
    if (err.code === 'NOT_BOOKED') return 'Зөвхөн баталгаажсан захиалгад үйлдэл хийнэ.'
    if (err.status === 404) return 'Олдсонгүй (идэвхгүй үйлчилгээ байж магадгүй).'
    if (err.code === 'VALIDATION') return 'Мэдээлэл буруу байна. Талбаруудаа шалгана уу.'
    return err.message
  }
  return 'Алдаа гарлаа. Дахин оролдоно уу.'
}

/**
 * The booking pages' errorComponent: a loader that failed (no connection, a
 * session that ran out) says why in Mongolian and offers a retry, instead of
 * the router's English default.
 */
export function BookingLoadFailed({ error }: ErrorComponentProps) {
  const router = useRouter()
  return (
    <Card className="mb-4 p-(--gutter)">
      <Alert className="mb-3">{bookingErrorText(error)}</Alert>
      <Button type="button" size="sm" onClick={() => void router.invalidate()}>
        Дахин оролдох
      </Button>
    </Card>
  )
}

/** The day's other bookings, in a tinted box above the dialog's fields. */
const previewClass = 'mb-4 rounded-md border border-border bg-surface-2 px-3.5 py-3 text-sm'

type DayPreviewResult = { date: string; kind: 'loaded'; day: ScheduleDay | null } | { date: string; kind: 'failed' }

/**
 * What else is on that day, so the admin doesn't double-book by eye. The API
 * refuses an overlap anyway (TIME_TAKEN); this just saves the round trip.
 * Admins aren't held to the open windows, so windows are shown, not enforced.
 *
 * Fetched here rather than in a loader: it follows the date as it is typed
 * inside a dialog, not the URL.
 */
function DayPreview({ date, ignoreId }: { date: string; ignoreId?: string }) {
  const [result, setResult] = useState<DayPreviewResult | null>(null)
  const dateIsComplete = ISO_DATE.test(date)

  useEffect(() => {
    if (!dateIsComplete) return
    // An answer for a date the admin has since changed is dropped.
    let current = true
    adminBookingApi.schedule(date, date).then(
      (days) => {
        if (current) setResult({ date, kind: 'loaded', day: days[0] ?? null })
      },
      () => {
        if (current) setResult({ date, kind: 'failed' })
      },
    )
    return () => {
      current = false
    }
  }, [date, dateIsComplete])

  // Only an answer for the date on screen: never the last day under a new heading.
  if (result === null || result.date !== date) return null
  if (result.kind === 'failed') {
    return <p className={cn(previewClass, MUTED)}>Энэ өдрийн захиалгыг харуулж чадсангүй.</p>
  }
  if (result.day === null) return null
  return <DayPreviewList day={result.day} ignoreId={ignoreId} />
}

function DayPreviewList({ day, ignoreId }: { day: ScheduleDay; ignoreId?: string }) {
  const taken = day.appointments.filter((a) => a.id !== ignoreId)
  return (
    <div className={previewClass}>
      <p className={STAT_LABEL}>{dayTitle(day.date)}</p>
      <p className={MUTED}>
        Нээлттэй:{' '}
        {day.windows.length === 0 ? 'хуваарь нээгээгүй' : day.windows.map((w) => `${slotTime(w.startsAt)}–${slotTime(w.endsAt)}`).join(', ')}
      </p>
      {taken.length === 0 ? (
        <p className={MUTED}>Захиалга алга.</p>
      ) : (
        <ul className="mt-1.5 flex list-none flex-col gap-1 p-0">
          {taken.map((a) => (
            <li key={a.id}>
              <b>
                {slotTime(a.startsAt)}–{slotTime(a.endsAt)}
              </b>{' '}
              {a.customerName} · {a.serviceName}
              {a.status === 'pending' && <span className={MUTED}> (төлбөр хүлээж буй)</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Radix supplies Esc, the focus trap and the page scroll lock. Mid-request
 * neither Esc nor the × may close it: the request would finish with nothing
 * on screen to show how it went.
 */
function BookingDialog({ title, onClose, children, busy }: { title: string; onClose: () => void; children: React.ReactNode; busy: boolean }) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose()
      }}
    >
      <DialogContent
        className="max-w-160"
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault()
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogCloseButton aria-label="Хаах" disabled={busy} />
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

/** The date and the time field always share a row, however narrow. */
export const whenColsClass = 'grid grid-cols-2 gap-4 xl:items-start'

/** A date and a time side by side: a 12-hour locale's AM/PM needs the room. */
export const whenInputClass = 'pr-1.5 pl-2.5'

interface BookingDraft {
  serviceId: string
  date: string
  time: string
  name: string
  phone: string
  email: string
  note: string
}

/**
 * A phone call or a walk-in: booked at once, no fee, any time — only an
 * overlap with another booking is refused. With an email, the confirmation
 * goes out.
 */
export function AddBookingDialog({
  services,
  defaultDate,
  onClose,
  onCreated,
}: {
  services: AdminService[]
  defaultDate: string
  onClose: () => void
  onCreated: (appointment: Appointment) => Promise<void>
}) {
  const active = services.filter((s) => s.isActive)
  const [draft, setDraft] = useState<BookingDraft>({
    serviceId: active[0]?.id ?? '',
    date: defaultDate,
    time: '',
    name: '',
    phone: '',
    email: '',
    note: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const service = active.find((s) => s.id === draft.serviceId)

  const change = (fields: Partial<BookingDraft>) => setDraft((current) => ({ ...current, ...fields }))

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const phoneDigits = draft.phone.replace(/\s/g, '')
    if (!PHONE_DIGITS.test(phoneDigits)) {
      setError('Утас 8 оронтой байна.')
      return
    }
    setBusy(true)
    try {
      const created = await adminBookingApi.createAppointment({
        serviceId: draft.serviceId,
        startsAt: ubInstant(draft.date, draft.time),
        customerName: draft.name.trim(),
        customerPhone: phoneDigits,
        customerEmail: draft.email.trim() || null,
        note: draft.note.trim() || null,
      })
      await onCreated(created)
    } catch (err) {
      setError(bookingErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <BookingDialog title="Гараар захиалга нэмэх" onClose={onClose} busy={busy}>
      <form className={dialogFormClass} onInvalidCapture={localizeValidity} onInput={clearValidity} onSubmit={submit}>
        <DialogBody>
          {active.length === 0 ? (
            <Alert className="mb-3">Идэвхтэй үйлчилгээ алга. Эхлээд Үйлчилгээ хэсэгт нэмнэ үү.</Alert>
          ) : (
            <AddBookingFields services={active} draft={draft} onChange={change} />
          )}
          {error && <Alert className="mb-3">{error}</Alert>}
        </DialogBody>
        <DialogFooter>
          <span className={MUTED}>
            {service && draft.time && ISO_DATE.test(draft.date)
              ? `${dayTitle(draft.date)} · ${draft.time} · ${formatDuration(service.durationMinutes)}`
              : 'Хуваарьт баригдахгүй. Зөвхөн давхцал хориглоно.'}
          </span>
          <div className={actionsClass}>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
              Болих
            </Button>
            <Button type="submit" size="sm" disabled={busy || active.length === 0}>
              {busy ? '…' : 'Захиалга нэмэх'}
            </Button>
          </div>
        </DialogFooter>
      </form>
    </BookingDialog>
  )
}

function AddBookingFields({
  services,
  draft,
  onChange,
}: {
  services: AdminService[]
  draft: BookingDraft
  onChange: (fields: Partial<BookingDraft>) => void
}) {
  return (
    <>
      <div className={COLS}>
        <Field>
          <FieldLabel>Үйлчилгээ</FieldLabel>
          <NativeSelect value={draft.serviceId} onChange={(e) => onChange({ serviceId: e.target.value })} required>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} · {formatDuration(s.durationMinutes)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <div className={whenColsClass}>
          <Field>
            <FieldLabel>Огноо</FieldLabel>
            <Input type="date" className={whenInputClass} value={draft.date} min={todayUb()} required onChange={(e) => onChange({ date: e.target.value })} />
          </Field>
          <Field>
            <FieldLabel>Цаг</FieldLabel>
            <Input type="time" className={whenInputClass} value={draft.time} step={300} required onChange={(e) => onChange({ time: e.target.value })} />
          </Field>
        </div>
      </div>

      <DayPreview date={draft.date} />

      <div className={COLS}>
        <Field>
          <FieldLabel>Нэр</FieldLabel>
          <Input value={draft.name} required maxLength={120} onChange={(e) => onChange({ name: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Утас</FieldLabel>
          <Input value={draft.phone} required inputMode="numeric" maxLength={9} onChange={(e) => onChange({ phone: e.target.value })} />
        </Field>
      </div>
      <div className={COLS}>
        <Field>
          <FieldLabel>И-мэйл (заавал биш, байвал баталгаа очно)</FieldLabel>
          <Input type="email" value={draft.email} maxLength={255} onChange={(e) => onChange({ email: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Тэмдэглэл (заавал биш)</FieldLabel>
          <Input value={draft.note} maxLength={500} onChange={(e) => onChange({ note: e.target.value })} placeholder="Утсаар захиалсан" />
        </Field>
      </div>
    </>
  )
}

/** Any time; the length stays as booked. The customer is emailed the new time. */
export function RescheduleDialog({
  appointment,
  onClose,
  onDone,
}: {
  appointment: Appointment
  onClose: () => void
  onDone: (appointment: Appointment) => Promise<void>
}) {
  const currentDate = localDateOf(new Date(appointment.startsAt))
  const [date, setDate] = useState(currentDate)
  const [time, setTime] = useState(slotTime(appointment.startsAt))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const moved = await adminBookingApi.reschedule(appointment.id, ubInstant(date, time))
      await onDone(moved)
    } catch (err) {
      setError(bookingErrorText(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <BookingDialog title={`Цаг өөрчлөх · ${appointment.bookingNo}`} onClose={onClose} busy={busy}>
      <form className={dialogFormClass} onSubmit={submit}>
        <DialogBody>
          <p className={cn(MUTED, 'mb-4')}>
            Одоо: <b>{dayTitle(currentDate)}</b>{' '}
            {slotTime(appointment.startsAt)}–{slotTime(appointment.endsAt)} · {appointment.serviceName}
          </p>
          <div className={COLS}>
            <Field>
              <FieldLabel>Шинэ огноо</FieldLabel>
              <Input type="date" value={date} required onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field>
              <FieldLabel>Шинэ цаг</FieldLabel>
              <Input type="time" value={time} step={300} required onChange={(e) => setTime(e.target.value)} />
            </Field>
          </div>
          <DayPreview date={date} ignoreId={appointment.id} />
          {error && <Alert className="mb-3">{error}</Alert>}
        </DialogBody>
        <DialogFooter>
          <span className={MUTED}>{appointment.customerEmail ? 'Үйлчлүүлэгчид и-мэйл очно.' : 'И-мэйлгүй. Утсаар мэдэгдэнэ үү.'}</span>
          <div className={actionsClass}>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onClose}>
              Болих
            </Button>
            <Button type="submit" size="sm" disabled={busy}>
              {busy ? '…' : 'Цаг өөрчлөх'}
            </Button>
          </div>
        </DialogFooter>
      </form>
    </BookingDialog>
  )
}

/**
 * Customer bookings that arrived while the page was open: ones a refresh
 * brought in that the page had not shown before, for the same range and
 * filter. A new range or filter starts over, since everything in it is new to
 * the screen, not to the shop. Counted by booking number.
 *
 * `reloading` is the route's loader running in the background: a view the
 * router has cached shows its old data first and the fresh data after, so
 * what a new view has seen is taken from the fresh data, or everything that
 * came in meanwhile would read as just arrived.
 */
export function useNewBookings(
  appointments: Appointment[],
  viewKey: string,
  reloading: boolean,
): { fresh: Appointment[]; dismiss: () => void } {
  const seen = useRef<{ viewKey: string; bookingNos: Set<string> } | null>(null)
  const [freshNos, setFreshNos] = useState<string[]>([])

  useEffect(() => {
    const previous = seen.current
    const present = new Set(appointments.map((a) => a.bookingNo))
    if (!previous || previous.viewKey !== viewKey) {
      seen.current = reloading ? null : { viewKey, bookingNos: present }
      setFreshNos([])
      return
    }
    const found = newOnlineBookings(previous.bookingNos, appointments)
    // Kept, not replaced: one that drops out of the list and comes back
    // (moved out of the range and back) is not news.
    for (const no of present) previous.bookingNos.add(no)
    // Added to the ones not yet dismissed; one that has left the list, or
    // has been cancelled, goes.
    const standing = new Set(appointments.filter((a) => a.status !== 'cancelled').map((a) => a.bookingNo))
    setFreshNos((shown) => {
      const kept = shown.filter((no) => standing.has(no))
      if (found.length === 0 && kept.length === shown.length) return shown
      return [...kept, ...found]
    })
  }, [appointments, viewKey, reloading])

  // A booking of several slots shows its first one still standing.
  const fresh = freshNos.flatMap((no) => appointments.find((a) => a.bookingNo === no && a.status !== 'cancelled') ?? [])
  return { fresh, dismiss: () => setFreshNos([]) }
}

/** Long enough to be seen from across the shop; the row stays in the list. */
const NEW_BOOKING_TOAST_MS = 15_000

/**
 * "Шинэ захиалга": bottom right from 640px, across the bottom on a phone.
 * Dark, the one thing on the page that is not white, so it is noticed; it
 * opens the booking, or goes away by itself.
 */
export function NewBookingToast({ fresh, onOpen, onDismiss }: { fresh: Appointment[]; onOpen: (a: Appointment) => void; onDismiss: () => void }) {
  const first = fresh[0]
  const key = fresh.map((a) => a.bookingNo).join(',')
  // The timer follows the bookings shown, not each render's new onDismiss.
  const dismissRef = useRef(onDismiss)
  dismissRef.current = onDismiss

  useEffect(() => {
    if (!key) return
    const timer = window.setTimeout(() => dismissRef.current(), NEW_BOOKING_TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [key])

  return (
    <div className="pointer-events-none fixed inset-x-(--gutter) bottom-(--gutter) z-30 flex justify-end sm:inset-x-auto sm:right-6 sm:bottom-6" role="status" aria-live="polite">
      {first && (
        <div key={key} className="pointer-events-auto flex max-w-full animate-rise-in items-center gap-3 rounded-lg bg-ink py-2.5 pr-2 pl-4 text-white shadow-pop motion-reduce:animate-none">
          <span className="size-2 shrink-0 rounded-full bg-brand-light" aria-hidden />
          <p className="min-w-0 text-sm leading-snug">
            <strong className="block font-semibold">Шинэ захиалга{fresh.length > 1 ? ` · ${fresh.length}` : ''}</strong>
            <span className="block truncate text-faint">
              {first.customerName} · {dayTitle(localDateOf(new Date(first.startsAt)))} {slotTime(first.startsAt)}
            </span>
          </p>
          <Button type="button" variant="light" size="sm" onClick={() => onOpen(first)}>
            Нээх
          </Button>
          <button type="button" className="flex size-9 shrink-0 items-center justify-center text-faint hover:text-white" aria-label="Хаах" onClick={onDismiss}>
            <span aria-hidden>✕</span>
          </button>
        </div>
      )}
    </div>
  )
}
