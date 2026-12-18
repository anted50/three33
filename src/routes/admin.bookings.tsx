import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import {
  HEAD_ACTIONS,
  ICON_BTN,
  ICON_BTN_NEUTRAL,
  MUTED,
  NOTE,
  PAGE_HEAD,
  PAGE_TITLE,
  STAT_LABEL,
} from '~/components/admin-bits'
import {
  AddBookingDialog,
  AppointmentBadge,
  BookingLoadFailed,
  NewBookingToast,
  RescheduleDialog,
  SourceBadge,
  bookingErrorText,
  segButtonClass,
  segClass,
  sideActionsClass,
  sideAlertClass,
  sideButtonClass,
  sideOkClass,
  sidePanelClass,
  useNewBookings,
} from '~/components/admin-booking'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card, CardHeader } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'
import { ConfirmDialog } from '~/components/confirm-dialog'
import { assertNever } from '~/lib/assert'
import { adminBookingApi } from '~/lib/booking/admin-api'
import type { Appointment, AppointmentStatus } from '~/lib/booking/admin-api'
import { addDays, dayTitle, formatDuration, localDateOf, slotTime, todayUb } from '~/lib/booking/calendar'
import { dayCount } from '~/lib/server/booking/time'
import { formatDateTime } from '~/lib/dates'
import { formatMnt } from '~/lib/money'

/**
 * Every booking, day by day: who, when, what, and whether the fee came in.
 * Picking a row opens it on the right with what an admin can do to a booking —
 * move it, cancel it, resend the confirmation. "Гараар нэмэх" enters a phone
 * call or a walk-in.
 */

type Show = 'booked' | 'cancelled' | 'pending' | 'all'

const searchSchema = z.object({
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  /** booked (default) · cancelled · pending (unpaid holds) · all = booked + cancelled */
  show: z.enum(['booked', 'cancelled', 'pending', 'all']).optional().catch(undefined),
  id: z.uuid().optional().catch(undefined),
})

/**
 * Most days the list asks for at once: the API's limit (MAX_SCHEDULE_DAYS in
 * schedule-plan.ts, which imports server-only code, so it is repeated here).
 */
const RANGE_DAYS_MAX = 93

/** The default view: today and the next six days. */
const defaultRange = () => ({ from: todayUb(), to: addDays(todayUb(), 6) })

/**
 * The range a URL asks for, made one the API accepts: a `to` before `from`
 * shows just `from`, and a range past the limit is cut short at the end,
 * instead of the page failing on a hand-typed date.
 */
function bookingsRange(search: { from?: string; to?: string }): { from: string; to: string } {
  const from = search.from ?? defaultRange().from
  const to = search.to ?? defaultRange().to
  if (to < from) return { from, to: from }
  if (dayCount(from, to) > RANGE_DAYS_MAX) return { from, to: addDays(from, RANGE_DAYS_MAX - 1) }
  return { from, to }
}

export const Route = createFileRoute('/admin/bookings')({
  // Reads /api/v1/admin from the browser, with the admin's session cookie.
  ssr: false,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ from: search.from, to: search.to, show: search.show }),
  loader: async ({ deps }) => {
    const { from, to } = bookingsRange(deps)
    const show: Show = deps.show ?? 'booked'
    const status: AppointmentStatus | undefined = show === 'all' ? undefined : show
    const [appointments, services, fee] = await Promise.all([
      adminBookingApi.appointments(from, to, status),
      adminBookingApi.services(),
      adminBookingApi.bookingFee(),
    ])
    return { appointments, services, bookingFee: fee.bookingFee, from, to, show }
  },
  errorComponent: BookingLoadFailed,
  component: Bookings,
})

const SHOW_OPTIONS: Array<{ key: Show; label: string }> = [
  { key: 'booked', label: 'Баталгаажсан' },
  { key: 'pending', label: 'Төлбөр хүлээж буй' },
  { key: 'cancelled', label: 'Цуцалсан' },
  { key: 'all', label: 'Бүгд' },
]

type DateRange = { from: string; to: string }

/**
 * The shown range stretched to take in `day`, so a booking just added is on
 * screen. When stretching would pass the API's limit, just that day.
 */
function rangeIncluding(range: DateRange, day: string): DateRange {
  const from = day < range.from ? day : range.from
  const to = day > range.to ? day : range.to
  if (dayCount(from, to) > RANGE_DAYS_MAX) return { from: day, to: day }
  return { from, to }
}

function Bookings() {
  const { appointments, services, bookingFee, from, to, show } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const router = useRouter()
  const [adding, setAdding] = useState(false)

  const selected = appointments.find((a) => a.id === search.id) ?? null
  const reloading = Route.useMatch({ select: (match) => match.isFetching !== false })
  const { fresh, dismiss } = useNewBookings(appointments, `${from}|${to}|${show}`, reloading)

  const setRange = (range: DateRange) => navigate({ search: (prev) => ({ ...prev, ...range, id: undefined }) })
  const setShow = (key: Show) => navigate({ search: (prev) => ({ ...prev, show: key === 'booked' ? undefined : key, id: undefined }) })
  const select = (id: string | undefined) => navigate({ search: (prev) => ({ ...prev, id }), replace: true })

  async function showCreated(created: Appointment) {
    setAdding(false)
    const day = localDateOf(new Date(created.startsAt))
    // Show the new booking even if it falls outside the current range.
    const range = rangeIncluding({ from, to }, day)
    await navigate({ search: (prev) => ({ ...prev, ...range, show: undefined, id: created.id }) })
    await router.invalidate()
  }

  return (
    <>
      <BookingsHeader bookingFee={bookingFee} onAdd={() => setAdding(true)} />
      <BookingStats appointments={appointments} from={from} to={to} />
      <BookingsToolbar from={from} to={to} show={show} onRange={setRange} onShow={setShow} />

      {/* The detail panel reads first on a narrow screen: it is what was just
          tapped. From 1200px it moves beside the list and follows the page down. */}
      <div className="grid grid-cols-1 items-start gap-4 3xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          {appointments.length === 0 ? (
            <p className={cn(MUTED, 'p-(--gutter)')}>Энэ хугацаанд захиалга алга.</p>
          ) : (
            <AppointmentTable appointments={appointments} selectedId={selected?.id} onSelect={select} />
          )}
        </Card>

        {selected ? (
          <BookingDetail key={selected.id} appointment={selected} onClose={() => select(undefined)} />
        ) : (
          <Card className={cn(sidePanelClass, 'hidden 3xl:sticky 3xl:top-4 3xl:block')}>
            <p className={MUTED}>Захиалга сонгоход дэлгэрэнгүй энд гарна.</p>
          </Card>
        )}
      </div>

      <NewBookingToast
        fresh={fresh}
        onDismiss={dismiss}
        onOpen={(a) => {
          dismiss()
          void select(a.id)
        }}
      />

      {adding && <AddBookingDialog services={services} defaultDate={todayUb()} onClose={() => setAdding(false)} onCreated={showCreated} />}
    </>
  )
}

function BookingsHeader({ bookingFee, onAdd }: { bookingFee: number | null; onAdd: () => void }) {
  return (
    <header className={PAGE_HEAD}>
      <div>
        <h1 className={PAGE_TITLE}>Цаг захиалга</h1>
        <p className={MUTED}>
          {bookingFee === null ? (
            <>
              Онлайн захиалга хаалттай. <Link to="/admin/services">Захиалгын төлбөр тохируулна уу</Link>.
            </>
          ) : (
            `Онлайн захиалга нээлттэй · урьдчилгаа ${formatMnt(bookingFee)}`
          )}
        </p>
      </div>
      <div className={HEAD_ACTIONS}>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/schedule">Хуваарь</Link>
        </Button>
        <Button type="button" size="sm" onClick={onAdd}>
          + Гараар нэмэх
        </Button>
      </div>
    </header>
  )
}

/** "10.29" */
const monthAndDay = (date: string) => date.slice(5).replace('-', '.')

const statCardClass = 'p-(--gutter)'
const statValueClass = 'mb-1.5 text-5xl leading-tighter font-bold tracking-tight tabular-nums'

function BookingStats({ appointments, from, to }: { appointments: Appointment[]; from: string; to: string }) {
  const booked = appointments.filter((a) => a.status === 'booked')
  const now = Date.now()
  const next = booked.find((a) => new Date(a.startsAt).getTime() > now)
  const feesPaid = appointments.filter((a) => a.source === 'online' && a.paidAt).reduce((sum, a) => sum + a.bookingFee, 0)

  return (
    <div className="mb-3 grid grid-cols-1 gap-3 md:grid-cols-3">
      <Card className={statCardClass}>
        <p className={STAT_LABEL}>Баталгаажсан</p>
        <p className={statValueClass}>{booked.length}</p>
        <p className={MUTED}>{from === to ? dayTitle(from) : `${monthAndDay(from)} — ${monthAndDay(to)}`}</p>
      </Card>
      <Card className={statCardClass}>
        <p className={STAT_LABEL}>Дараагийн захиалга</p>
        <p className={statValueClass}>{next ? slotTime(next.startsAt) : '—'}</p>
        <p className={MUTED}>{next ? `${dayTitle(localDateOf(new Date(next.startsAt)))} · ${next.customerName}` : 'Энэ хугацаанд алга'}</p>
      </Card>
      <Card className={statCardClass}>
        <p className={STAT_LABEL}>Орсон урьдчилгаа</p>
        <p className={statValueClass}>{formatMnt(feesPaid)}</p>
        <p className={MUTED}>Харуулж буй онлайн захиалгаас</p>
      </Card>
    </div>
  )
}

const dateInputClass = 'h-9 min-h-0 w-auto px-2.5 text-sm'

function BookingsToolbar({
  from,
  to,
  show,
  onRange,
  onShow,
}: {
  from: string
  to: string
  show: Show
  onRange: (range: DateRange) => void
  onShow: (show: Show) => void
}) {
  const today = todayUb()
  /* The date fields carry a label above the input, so the row is bottom-aligned:
     centred, every control's bottom edge sat at a different height. Their
     inputs are 36px, level with the segmented filter beside them. */
  return (
    <div className="mb-3 flex flex-wrap items-end gap-x-5 gap-y-2">
      <div className="mb-0 flex flex-wrap items-end gap-x-5 gap-y-3">
        <div className={segClass} role="group" aria-label="Хугацаа">
          <button type="button" className={segButtonClass} data-active={from === today && to === today} onClick={() => onRange({ from: today, to: today })}>
            Өнөөдөр
          </button>
          <button type="button" className={segButtonClass} data-active={from === today && to === addDays(today, 6)} onClick={() => onRange(defaultRange())}>
            7 хоног
          </button>
          <button
            type="button"
            className={segButtonClass}
            data-active={from === today && to === addDays(today, 29)}
            onClick={() => onRange({ from: today, to: addDays(today, 29) })}
          >
            30 хоног
          </button>
        </div>
        <Field className="mb-0">
          <FieldLabel className="mb-1">Эхлэх огноо</FieldLabel>
          <Input type="date" className={dateInputClass} value={from} max={to} onChange={(e) => e.target.value && onRange({ from: e.target.value, to })} />
        </Field>
        <Field className="mb-0">
          <FieldLabel className="mb-1">Дуусах огноо</FieldLabel>
          <Input
            type="date"
            className={dateInputClass}
            value={to}
            min={from}
            max={addDays(from, RANGE_DAYS_MAX - 1)}
            onChange={(e) => e.target.value && onRange({ from, to: e.target.value })}
          />
        </Field>
      </div>
      <div className={segClass} role="group" aria-label="Төлөв">
        {SHOW_OPTIONS.map((option) => (
          <button key={option.key} type="button" className={segButtonClass} data-active={show === option.key} onClick={() => onShow(option.key)}>
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Grouped by Ulaanbaatar day, in order (the API returns them earliest first). */
function groupByDay(appointments: Appointment[]): Map<string, Appointment[]> {
  const byDay = new Map<string, Appointment[]>()
  for (const appointment of appointments) {
    const day = localDateOf(new Date(appointment.startsAt))
    const rows = byDay.get(day)
    if (rows) rows.push(appointment)
    else byDay.set(day, [appointment])
  }
  return byDay
}

function AppointmentTable({
  appointments,
  selectedId,
  onSelect,
}: {
  appointments: Appointment[]
  selectedId: string | undefined
  onSelect: (id: string) => void
}) {
  const today = todayUb()
  // A phone keeps time, client and service. Source is in the row's panel,
  // and status is both the filter above and the row's grey strike-through.
  return (
    <Table fit>
      <TableHeader>
        <TableRow>
          <TableHead>Цаг</TableHead>
          <TableHead>Үйлчлүүлэгч</TableHead>
          <TableHead>Үйлчилгээ</TableHead>
          <TableHead wide>Эх сурвалж</TableHead>
          <TableHead wide>Төлөв</TableHead>
        </TableRow>
      </TableHeader>
      {[...groupByDay(appointments)].map(([day, rows]) => (
        <TableBody key={day}>
          {/* Day headings between the rows. */}
          <TableRow>
            <TableHead colSpan={5}>
              {dayTitle(day)}
              {day === today && ' · Өнөөдөр'}
              <span className="float-right tracking-normal normal-case">{rows.length} захиалга</span>
            </TableHead>
          </TableRow>
          {rows.map((a) => (
            <AppointmentRow key={a.id} appointment={a} selected={a.id === selectedId} onSelect={() => onSelect(a.id)} />
          ))}
        </TableBody>
      ))}
    </Table>
  )
}

/**
 * The picked row is marked like the rail: grey, with an accent bar down its
 * left edge. A cancelled one is greyed and its name and time struck through.
 */
const rowClass =
  'cursor-pointer data-[selected=true]:[&>td]:bg-surface data-[selected=true]:[&>td:first-child]:relative data-[selected=true]:[&>td:first-child]:before:absolute data-[selected=true]:[&>td:first-child]:before:inset-y-0 data-[selected=true]:[&>td:first-child]:before:left-0 data-[selected=true]:[&>td:first-child]:before:w-0.5 data-[selected=true]:[&>td:first-child]:before:bg-brand data-[status=cancelled]:[&>td]:text-muted-foreground data-[status=cancelled]:[&_a]:line-through data-[status=cancelled]:[&_b]:line-through'

function AppointmentRow({ appointment: a, selected, onSelect }: { appointment: Appointment; selected: boolean; onSelect: () => void }) {
  return (
    <TableRow className={rowClass} data-selected={selected} data-status={a.status} onClick={onSelect}>
      <TableCell className="tabular-nums">
        <b>{slotTime(a.startsAt)}</b>
        <span className={MUTED}> – {slotTime(a.endsAt)}</span>
      </TableCell>
      <TableCell>
        {/* A real link too, so keyboard users can open a row. */}
        <Link to="/admin/bookings" search={(prev) => ({ ...prev, id: a.id })} replace>
          {a.customerName}
        </Link>
        <div className={cn(MUTED, 'tabular-nums')}>{a.customerPhone}</div>
      </TableCell>
      <TableCell>
        {a.serviceName}
        <div className={MUTED}>{formatDuration(a.durationMinutes)}</div>
      </TableCell>
      <TableCell wide>
        <SourceBadge source={a.source} />
      </TableCell>
      <TableCell wide>
        <AppointmentBadge status={a.status} />
      </TableCell>
    </TableRow>
  )
}

type Message = { kind: 'ok' | 'error'; text: string }

function resendMessage(outcome: 'sent' | 'mail_disabled' | 'no_email', email: string | null): Message {
  if (outcome === 'sent') return { kind: 'ok', text: `Баталгааг ${email} руу дахин илгээлээ.` }
  if (outcome === 'no_email') return { kind: 'error', text: 'Энэ захиалгад и-мэйл алга.' }
  if (outcome === 'mail_disabled') return { kind: 'error', text: 'И-мэйл илгээх тохиргоогүй байна (RESEND_API_KEY).' }
  return assertNever(outcome, 'resendMessage: unknown outcome')
}

function BookingDetail({ appointment: a, onClose }: { appointment: Appointment; onClose: () => void }) {
  const router = useRouter()
  const navigate = Route.useNavigate()
  const [dialog, setDialog] = useState<'reschedule' | 'cancel' | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)

  async function resend() {
    setBusy(true)
    setMessage(null)
    try {
      const { outcome } = await adminBookingApi.resendConfirmation(a.id)
      setMessage(resendMessage(outcome, a.customerEmail))
    } catch (err) {
      setMessage({ kind: 'error', text: bookingErrorText(err) })
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    setBusy(true)
    setMessage(null)
    try {
      await adminBookingApi.cancel(a.id)
      setDialog(null)
      // Stay on it: "Бүгд" still lists it, now marked cancelled, instead of
      // it vanishing from the default (confirmed-only) view.
      await navigate({ search: (prev) => ({ ...prev, show: prev.show === 'cancelled' ? 'cancelled' : 'all' }), replace: true })
      await router.invalidate()
    } catch (err) {
      setDialog(null)
      setMessage({ kind: 'error', text: bookingErrorText(err) })
    } finally {
      setBusy(false)
    }
  }

  async function rescheduled() {
    setDialog(null)
    // The API sends the email in the background and doesn't report back, so promise no more than that.
    setMessage({ kind: 'ok', text: a.customerEmail ? 'Цагийг өөрчиллөө. Үйлчлүүлэгчид и-мэйлээр мэдэгдэнэ.' : 'Цагийг өөрчиллөө. И-мэйлгүй тул утсаар мэдэгдэнэ үү.' })
    await router.invalidate()
  }

  return (
    <Card className="max-3xl:-order-1 3xl:sticky 3xl:top-4">
      <BookingDetailHead appointment={a} onClose={onClose} />
      <BookingWhen appointment={a} />
      <BookingFacts appointment={a} />

      {message && (message.kind === 'ok' ? <p className={sideOkClass}>{message.text}</p> : <Alert className={sideAlertClass}>{message.text}</Alert>)}

      <BookingActions appointment={a} busy={busy} onReschedule={() => setDialog('reschedule')} onResend={resend} onCancel={() => setDialog('cancel')} />

      {dialog === 'reschedule' && <RescheduleDialog appointment={a} onClose={() => setDialog(null)} onDone={rescheduled} />}
      {dialog === 'cancel' && (
        <ConfirmDialog
          title="Захиалга цуцлах уу?"
          message={cancelWarning(a)}
          confirmLabel="Цуцлах"
          cancelLabel="Үгүй"
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={cancel}
        />
      )}
    </Card>
  )
}

function BookingDetailHead({ appointment: a, onClose }: { appointment: Appointment; onClose: () => void }) {
  return (
    <CardHeader>
      <div>
        <p className={STAT_LABEL}>{a.bookingNo}</p>
        <h2 className="text-xl">{a.customerName}</h2>
      </div>
      {/* Close the panel and the status badge, close together. */}
      <div className="flex items-center justify-end gap-2">
        <AppointmentBadge status={a.status} />
        <Button type="button" variant="outline" size="icon" className={cn(ICON_BTN, ICON_BTN_NEUTRAL)} aria-label="Хаах" title="Хаах" onClick={onClose}>
          ×
        </Button>
      </div>
    </CardHeader>
  )
}

function cancelWarning(a: Appointment): string {
  const date = localDateOf(new Date(a.startsAt))
  const emailNote = a.customerEmail ? 'Үйлчлүүлэгчид и-мэйл очно. ' : ''
  const feeNote = a.source === 'online' ? `${formatMnt(a.bookingFee)} урьдчилгаа буцаагдахгүй.` : ''
  return `${a.customerName} · ${dayTitle(date)} ${slotTime(a.startsAt)}. ${emailNote}${feeNote}`
}

function BookingWhen({ appointment: a }: { appointment: Appointment }) {
  const date = localDateOf(new Date(a.startsAt))
  return (
    <div className="flex items-center gap-3.5 border-b border-border px-(--gutter) py-4">
      <span className="w-13 shrink-0 border border-ink text-center leading-none">
        <small className="block bg-ink py-0.5 text-3xs text-white">{Number(date.slice(5, 7))}-р сар</small>
        <b className="block py-1 text-3xl">{Number(date.slice(8, 10))}</b>
      </span>
      <div>
        <div className="text-lg font-bold tabular-nums">
          {slotTime(a.startsAt)} — {slotTime(a.endsAt)}
        </div>
        <div className={MUTED}>
          {dayTitle(date)} · {a.serviceName} · {formatDuration(a.durationMinutes)}
        </div>
      </div>
    </div>
  )
}

function feeText(a: Appointment): string {
  if (a.source === 'admin') return 'Байхгүй'
  if (a.paidAt) return `${formatMnt(a.bookingFee)} · ${formatDateTime(a.paidAt)}`
  return `${formatMnt(a.bookingFee)}, төлөгдөөгүй`
}

const kvTermClass = 'm-0 border-b border-border py-2.5 pr-0 pl-(--gutter) text-muted-foreground'
const kvDescClass = 'm-0 border-b border-border px-(--gutter) py-2.5 text-right font-semibold wrap-anywhere [&_a]:text-inherit'

function BookingFacts({ appointment: a }: { appointment: Appointment }) {
  return (
    <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] text-sm">
      <dt className={kvTermClass}>Утас</dt>
      <dd className={kvDescClass}>
        <a href={`tel:+976${a.customerPhone}`} className="tabular-nums">
          {a.customerPhone}
        </a>
      </dd>
      <dt className={kvTermClass}>И-мэйл</dt>
      <dd className={kvDescClass}>{a.customerEmail ?? '—'}</dd>
      <dt className={kvTermClass}>Эх сурвалж</dt>
      <dd className={kvDescClass}>{a.source === 'online' ? 'Онлайн' : 'Гараар оруулсан'}</dd>
      <dt className={kvTermClass}>Урьдчилгаа</dt>
      <dd className={kvDescClass}>{feeText(a)}</dd>
      {a.status === 'pending' && a.expiresAt && (
        <>
          <dt className={kvTermClass}>Хадгалах хугацаа</dt>
          <dd className={kvDescClass}>{formatDateTime(a.expiresAt)} хүртэл</dd>
        </>
      )}
      {a.cancelledAt && (
        <>
          <dt className={kvTermClass}>Цуцалсан</dt>
          <dd className={kvDescClass}>{formatDateTime(a.cancelledAt)}</dd>
        </>
      )}
      {a.note && (
        <>
          <dt className={kvTermClass}>Тэмдэглэл</dt>
          <dd className={kvDescClass}>{a.note}</dd>
        </>
      )}
    </dl>
  )
}

/** Only a confirmed booking can be moved, resent or cancelled; an unpaid hold resolves itself. */
function BookingActions({
  appointment: a,
  busy,
  onReschedule,
  onResend,
  onCancel,
}: {
  appointment: Appointment
  busy: boolean
  onReschedule: () => void
  onResend: () => void
  onCancel: () => void
}) {
  if (a.status === 'pending') {
    return <p className={cn(NOTE, 'p-(--gutter)')}>Төлбөр орвол автоматаар баталгаажна; орохгүй бол хугацаа дуусахад устна.</p>
  }
  if (a.status === 'cancelled') return null
  return (
    <div className={sideActionsClass}>
      <Button type="button" className={sideButtonClass} disabled={busy} onClick={onReschedule}>
        Цаг өөрчлөх
      </Button>
      <Button type="button" variant="outline" className={sideButtonClass} disabled={busy || !a.customerEmail} onClick={onResend}>
        {busy ? '…' : 'Баталгаа дахин илгээх'}
      </Button>
      <Button type="button" variant="outline-destructive" className={sideButtonClass} disabled={busy} onClick={onCancel}>
        Цуцлах
      </Button>
      <p className={NOTE}>Цуцалбал цаг чөлөөлөгдөж, үйлчлүүлэгчид и-мэйл очно. Онлайн урьдчилгаа буцаагдахгүй.</p>
    </div>
  )
}
