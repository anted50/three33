import { useState } from 'react'
import type { FormEvent } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import { BookingBar, BookingDock, BookingShell, BookingTitle, PhoneCopyBar, SectionHead, Steps, useIsDesktop } from '~/components/booking/shell'
import { PhoneCopy } from '~/components/phone-copy'
import { ClockIcon, InfoIcon, ScissorsIcon } from '~/components/booking/icons'
import { DayPicker } from '~/components/booking/day-picker'
import { TimeGrid } from '~/components/booking/time-grid'
import { OrderCard, SummaryCard, dayOf, timeRange } from '~/components/booking/summary'
import { BookingApiError, bookingApi, loadFailureHint } from '~/lib/booking/api'
import type { BookableService, SlotDays } from '~/lib/booking/api'
import { formatDuration, shortDay, slotTime, todayUb } from '~/lib/booking/calendar'
import { heldBooking, rememberBooking } from '~/lib/booking/held'
import { assert } from '~/lib/assert'
import { formatMnt } from '~/lib/money'

/**
 * Service → time → details, then the QPay fee on /booking/$bookingNo.
 *
 * Every choice lives in the URL, so the phone's back button walks back
 * through the steps and a refresh loses nothing. Phones show one step per
 * screen; desktop shows service and time side by side (booking.css).
 */

/** How far ahead the calendar reaches — the API's maximum per request. */
const SLOT_DAYS = 31

const searchSchema = z.object({
  service: z.uuid().optional().catch(undefined),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .catch(undefined),
  time: z.iso.datetime({ offset: true }).optional().catch(undefined),
  step: z.enum(['service', 'time', 'details']).optional().catch(undefined),
  /** A slot someone else took while this customer was filling in the form. */
  taken: z.iso.datetime({ offset: true }).optional().catch(undefined),
})

type Search = z.infer<typeof searchSchema>

export const Route = createFileRoute('/booking/')({
  // Talks to /api/v1/public from the browser; nothing to render on the server.
  ssr: false,
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ service: search.service }),
  loader: async ({ deps }) => {
    const options = await bookingApi.options()
    const service = options.services.find((s) => s.id === deps.service)
    const slots = service && options.bookingFee !== null ? await bookingApi.slots(service.id, todayUb(), SLOT_DAYS) : null
    return { options, slots }
  },
  component: BookingFlow,
  pendingComponent: BookingLoading,
  errorComponent: BookingFailed,
})

interface Form {
  name: string
  phone: string
  email: string
  note: string
}

type FormErrors = Partial<Record<keyof Form, string>>

type Step = 'service' | 'time' | 'details'

/** Mirrors the API's own rules (api/input.ts), so most mistakes never leave the page. */
function validate(form: Form): FormErrors {
  const errors: FormErrors = {}
  if (!form.name.trim()) errors.name = 'Нэрээ оруулна уу'
  if (!/^\d{8}$/.test(form.phone.replace(/\s/g, ''))) errors.phone = '8 оронтой дугаар оруулна уу'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'И-мэйл хаяг буруу байна'
  return errors
}

type Slots = SlotDays['days']

function BookingFlow() {
  const { options, slots } = Route.useLoaderData()
  if (options.bookingFee === null) return <BookingClosed />
  return <OpenBookingFlow services={options.services} fee={options.bookingFee} days={slots?.days ?? []} />
}

/**
 * What the URL picks, checked against what the loader found. The URL may be
 * stale or shared, so each choice counts only if it still exists: a service
 * that is listed, a day in range, a time that is free right now.
 */
function selectionOf(services: BookableService[], days: Slots, search: Search) {
  const service = services.find((s) => s.id === search.service) ?? null
  const open = new Set(days.filter((d) => d.slots.length > 0).map((d) => d.date))
  const date = search.date && days.some((d) => d.date === search.date) ? search.date : (days.find((d) => d.slots.length > 0)?.date ?? null)
  const daySlots = days.find((d) => d.date === date)?.slots ?? []
  // Compared as instants: the URL may spell the time differently.
  const wanted = search.time ? new Date(search.time).getTime() : null
  const time = service && wanted !== null ? (daySlots.find((s) => new Date(s).getTime() === wanted) ?? null) : null
  const endsAt = time && service ? new Date(new Date(time).getTime() + service.durationMinutes * 60_000).toISOString() : null

  // Details need a time, and a time needs a service: fall back to the step that is missing.
  const requested: Step = search.step ?? (service ? 'time' : 'service')
  let step: Step = requested
  if (!service) step = 'service'
  else if (requested === 'details' && !time) step = 'time'
  if (step === 'details') assert(time !== null, 'the details step is reached only with a free time')
  if (time !== null) assert(daySlots.includes(time), 'a picked time is one of the day\'s free slots')

  return { service, open, date, daySlots, time, endsAt, step }
}

function OpenBookingFlow({ services, fee, days }: { services: BookableService[]; fee: number; days: Slots }) {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const desktop = useIsDesktop()
  const { service, open, date, daySlots, time, endsAt, step } = selectionOf(services, days, search)

  /** Choices within a step replace the history entry; moving between steps pushes one. */
  const go = (patch: Partial<Search>, replace = false) =>
    navigate({ search: (prev: Search) => ({ ...prev, ...patch }), replace })

  const booking = useCreateBooking(go)

  const pickService = (s: BookableService) =>
    void go({ service: s.id, date: undefined, time: undefined, taken: undefined, step: desktop ? 'time' : 'service' }, true)

  // Desktop shows service and time together, so it is on step 2 once a service is picked.
  const current = step === 'details' ? 3 : step === 'time' || (desktop && service) ? 2 : 1

  return (
    <BookingShell>
      <div className="bk-flow" data-step={step}>
        <div className="bk-flow__steps">
          <Steps current={current} />
        </div>
        <div className="bk-flow__main">
          {step === 'details' && service && time && endsAt ? (
            <DetailsStep
              booking={booking}
              service={service}
              time={time}
              endsAt={endsAt}
              onBack={() => void go({ step: 'time' })}
            />
          ) : (
            <>
              <ServiceSection services={services} selected={service} onPick={pickService} />
              <TimeSection
                service={service}
                days={days}
                open={open}
                date={date}
                daySlots={daySlots}
                time={time}
                taken={search.taken}
                onBack={desktop ? undefined : () => void go({ step: 'service' })}
                onPickDate={(d) => void go({ date: d, time: undefined, taken: undefined }, true)}
                onPickTime={(slot) => void go({ time: slot, taken: undefined }, true)}
              />
            </>
          )}
        </div>

        <SummaryCard
          service={service?.name ?? null}
          durationMinutes={service?.durationMinutes ?? null}
          startsAt={time}
          endsAt={endsAt}
          price={service?.price ?? null}
          fee={fee}
          dock={<StepDock step={step} service={service} time={time} endsAt={endsAt} fee={fee} />}
        >
          <StepBar
            step={step}
            desktop={desktop}
            service={service}
            time={time}
            submitting={booking.submitting}
            onNext={(next) => void go({ step: next })}
          />
        </SummaryCard>
      </div>
    </BookingShell>
  )
}

type Go = (patch: Partial<Search>, replace?: boolean) => Promise<void>

/** Why a create failed, as far as the customer is concerned. */
type CreateFailure = 'slot_gone' | 'hold' | 'booking_off' | 'failed'

function failureOf(error: unknown): CreateFailure {
  if (!(error instanceof BookingApiError)) return 'failed'
  // Someone got there first, or the time passed (any 400 but a form mistake).
  if (error.code === 'TIME_TAKEN') return 'slot_gone'
  if (error.code === 'NOT_AVAILABLE') return 'slot_gone'
  if (error.status === 400 && error.code !== 'VALIDATION') return 'slot_gone'
  if (error.code === 'HOLD_EXISTS') return 'hold'
  if (error.code === 'BOOKING_OFF') return 'booking_off'
  return 'failed'
}

/**
 * The details form's state and its submit: create the booking, remember it
 * in this browser, and go to its payment page.
 */
function useCreateBooking(go: Go) {
  const navigate = Route.useNavigate()
  const router = useRouter()
  const [form, setForm] = useState<Form>({ name: '', phone: '', email: '', note: '' })
  const [errors, setErrors] = useState<FormErrors>({})
  const [problem, setProblem] = useState<'hold' | 'failed' | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function submit(service: BookableService, time: string) {
    if (submitting) return
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSubmitting(true)
    setProblem(null)
    try {
      const created = await bookingApi.create({
        serviceId: service.id,
        startsAt: time,
        customerName: form.name.trim(),
        customerPhone: form.phone.replace(/\s/g, ''),
        customerEmail: form.email.trim(),
        note: form.note.trim() || null,
      })
      rememberBooking({ bookingNo: created.bookingNo, token: created.token, email: form.email.trim().toLowerCase() })
      await navigate({ to: '/booking/$bookingNo', params: { bookingNo: created.bookingNo }, search: { t: created.token } })
    } catch (error) {
      const failure = failureOf(error)
      if (failure === 'failed') console.error('Booking failed', error)
      if (failure === 'slot_gone') {
        // Fresh slots, then back to the times with a note about the lost one.
        await router.invalidate()
        await go({ step: 'time', time: undefined, taken: time })
      } else if (failure === 'booking_off') {
        // The loader now finds no fee, and the page turns into BookingClosed.
        await router.invalidate()
      } else {
        setProblem(failure)
      }
    } finally {
      setSubmitting(false)
    }
  }

  /**
   * Typing into a field. Errors appear only on submit; once one is showing,
   * it is re-checked on each keystroke so it goes away as soon as the field
   * is right, and no new errors appear for fields not yet touched.
   */
  function update(field: keyof Form, value: string) {
    const next = { ...form, [field]: value }
    setForm(next)
    if (errors[field]) setErrors({ ...errors, [field]: validate(next)[field] })
  }

  return { form, update, errors, problem, submitting, submit }
}

type BookingForm = ReturnType<typeof useCreateBooking>

function DetailsStep({
  booking,
  service,
  time,
  endsAt,
  onBack,
}: {
  booking: BookingForm
  service: BookableService
  time: string
  endsAt: string
  onBack: () => void
}) {
  const { form, update, errors, problem } = booking

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void booking.submit(service, time)
  }

  const edit = (
    <button type="button" className="bk-link" onClick={onBack}>
      Засах
    </button>
  )

  return (
    <form id="bk-details" className="bk-sec" onSubmit={onSubmit} noValidate>
      <BookingTitle className="bk-only-mobile" onBack={onBack} backLabel="Цаг">
        Таны мэдээлэл
      </BookingTitle>
      <SectionHead n={3} title="Таны мэдээлэл" hint={edit} />

      <div className="bk-only-mobile">
        <OrderCard
          service={service.name}
          durationMinutes={service.durationMinutes}
          startsAt={time}
          endsAt={endsAt}
          price={null}
          action={edit}
        />
      </div>

      <div className="bk-fields">
        <Field label="Нэр" error={errors.name}>
          <input value={form.name} onChange={(e) => update('name', e.target.value)} autoComplete="name" maxLength={120} />
        </Field>
        <Field label="Утас" hint="8 оронтой" error={errors.phone}>
          <span className="bk-input bk-input--phone">
            <span className="bk-input__prefix">+976</span>
            <input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={9}
            />
          </span>
        </Field>
        <Field label="И-мэйл" hint="Баталгаажуулалт энд ирнэ" error={errors.email} wide>
          <input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} autoComplete="email" maxLength={255} />
        </Field>
        <Field label="Тэмдэглэл" hint="Заавал биш" wide>
          <textarea
            value={form.note}
            onChange={(e) => update('note', e.target.value)}
            placeholder="Тэмдэглэл"
            maxLength={500}
            rows={2}
          />
        </Field>
      </div>

      {problem === 'hold' && <HoldExists />}
      {problem === 'failed' && (
        <Alert tone="red" title="Төлбөр эхлүүлж чадсангүй">
          Цаг тань хадгалагдаагүй. Хэсэг хүлээгээд дахин оролдоно уу.
        </Alert>
      )}
    </form>
  )
}

function ServiceSection({
  services,
  selected,
  onPick,
}: {
  services: BookableService[]
  selected: BookableService | null
  onPick: (service: BookableService) => void
}) {
  return (
    <section className="bk-sec bk-sec--service">
      <BookingTitle className="bk-only-mobile">Цаг захиалах</BookingTitle>
      <SectionHead n={1} title="Үйлчилгээ" hint="Үнийг газар дээр төлнө" />
      <ul className="bk-services">
        {services.map((s) => {
          const on = s.id === selected?.id
          return (
            <li key={s.id}>
              <button type="button" className="bk-service" aria-pressed={on} onClick={() => onPick(s)}>
                <span className="bk-radio" data-on={on} />
                <span className="bk-service__text">
                  <span className="bk-service__name">{s.name}</span>
                  {s.description && <span className="bk-service__desc">{s.description}</span>}
                  <span className="bk-service__meta">
                    <ClockIcon size={16} />
                    {formatDuration(s.durationMinutes)}
                  </span>
                </span>
                {s.price !== null && <span className="bk-service__price">{formatMnt(s.price)}</span>}
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function TimeSection({
  service,
  days,
  open,
  date,
  daySlots,
  time,
  taken,
  onBack,
  onPickDate,
  onPickTime,
}: {
  service: BookableService | null
  days: Slots
  open: Set<string>
  date: string | null
  daySlots: string[]
  time: string | null
  taken: string | undefined
  onBack: (() => void) | undefined
  onPickDate: (date: string) => void
  onPickTime: (slot: string) => void
}) {
  return (
    <section className="bk-sec bk-sec--time">
      <BookingTitle className="bk-only-mobile" onBack={onBack} backLabel="Үйлчилгээ">
        Цагаа сонгоно уу
      </BookingTitle>
      {service && (
        <span className="bk-chip bk-only-mobile">
          <ClockIcon size={20} />
          <b>{service.name}</b>
          <span>· {formatDuration(service.durationMinutes)}</span>
        </span>
      )}
      <SectionHead n={2} title="Огноо, цаг" hint="Улаанбаатарын цагаар" />
      {!service ? (
        <p className="bk-muted bk-empty">Эхлээд үйлчилгээгээ сонгоно уу.</p>
      ) : open.size === 0 ? (
        <div className="bk-empty">
          <p>Энэ сар цаг алга.</p>
          <p className="bk-muted">
            Утсаар холбогдоно уу: <PhoneCopy />
          </p>
        </div>
      ) : (
        <div className="bk-when">
          <DayPicker dates={days.map((d) => d.date)} open={open} selected={date} onSelect={onPickDate} />
          <div className="bk-when__times">
            {taken && (
              <Alert tone="red" title={`${slotTime(taken)} дөнгөж сая захиалагдлаа`}>
                Өөр хүн таныг түрүүлж авлаа. Өөр цаг сонгоно уу.
              </Alert>
            )}
            {date && (
              <>
                <h4 className="bk-dayhead">{shortDay(date)}</h4>
                <TimeGrid slots={daySlots} selected={time} onSelect={onPickTime} />
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

/** The line above the phone's button: the fee note, then the picked time, then the fee. */
function StepDock({
  step,
  service,
  time,
  endsAt,
  fee,
}: {
  step: Step
  service: BookableService | null
  time: string | null
  endsAt: string | null
  fee: number
}) {
  if (step === 'details') {
    return (
      <div className="bk-dock__info">
        <div>
          <small>Захиалгын төлбөр</small>
          <b className="bk-dock__big">{formatMnt(fee)}</b>
        </div>
      </div>
    )
  }
  if (step === 'time' && service && time && endsAt) {
    return (
      <div className="bk-dock__info">
        <div>
          <small>{dayOf(time)}</small>
          <b>{timeRange(time, endsAt)}</b>
        </div>
        <div data-end>
          <small>{service.name}</small>
          <b>{formatDuration(service.durationMinutes)}</b>
        </div>
      </div>
    )
  }
  if (step === 'service') {
    return (
      <p className="bk-note">
        <InfoIcon />
        <span>
          Урьдчилгаа <b>{formatMnt(fee)}</b> төлнө.
        </span>
      </p>
    )
  }
  return null
}

/** The button: submit on details, otherwise on to the next step. */
function StepBar({
  step,
  desktop,
  service,
  time,
  submitting,
  onNext,
}: {
  step: Step
  desktop: boolean
  service: BookableService | null
  time: string | null
  submitting: boolean
  onNext: (step: Step) => void
}) {
  // Each bar has its own key so React mounts a new <button> per step. Reused,
  // the "next" button would turn into the form's submit button while its own
  // click is still being handled, and the browser would finish that click by
  // submitting the empty form — showing every field error on arrival.
  if (step === 'details') {
    return (
      <BookingBar
        key="pay"
        type="submit"
        form="bk-details"
        tone="red"
        label={submitting ? 'Төлбөр үүсгэж байна…' : 'QPay-р төлөх'}
        arrow={!submitting}
        disabled={submitting}
      />
    )
  }
  if (step === 'service' && !desktop) {
    return <BookingBar key="to-time" label="Үргэлжлүүлэх" arrow disabled={!service} onClick={() => onNext('time')} />
  }
  return <BookingBar key="to-details" label="Үргэлжлүүлэх" arrow disabled={!time} onClick={() => onNext('details')} />
}

/** Label above the input, a hint to its right, the error under it. */
function Field({
  label,
  hint,
  error,
  wide,
  children,
}: {
  label: string
  hint?: string
  error?: string
  wide?: boolean
  children: React.ReactNode
}) {
  return (
    <label className="bk-field" data-invalid={Boolean(error)} data-wide={wide}>
      <span className="bk-field__top">
        <span className="bk-field__label">{label}</span>
        {hint && <span className="bk-field__hint">{hint}</span>}
      </span>
      {children}
      {error && <span className="bk-field__error">{error}</span>}
    </label>
  )
}

/** A boxed message: red for what went wrong, grey for what to know. */
function Alert({ tone, title, children }: { tone: 'red' | 'grey'; title: string; children: React.ReactNode }) {
  return (
    <div className="bk-alert" data-tone={tone} role="alert">
      <InfoIcon size={18} />
      <div>
        <b>{title}</b>
        <span>{children}</span>
      </div>
    </div>
  )
}

/** HOLD_EXISTS: one unpaid booking per phone/email at a time. Point at it. */
function HoldExists() {
  const held = heldBooking()
  return (
    <>
      <Alert tone="grey" title="Танд төлөгдөөгүй захиалга байна">
        Энэ утас/и-мэйлээр төлбөр хүлээж буй цаг бий. Түүнийгээ төлөх эсвэл хугацаа дуусахыг хүлээнэ үү.
      </Alert>
      {held && (
        <Link to="/booking/$bookingNo" params={{ bookingNo: held.bookingNo }} search={{ t: held.token }} className="bk-bar" data-tone="light">
          <span>Хадгалсан захиалга руу</span>
        </Link>
      )}
    </>
  )
}

/** No booking fee set: online booking is off. Phone instead. */
function BookingClosed() {
  return (
    <BookingShell>
      <div className="bk-center">
        <ScissorsIcon size={24} />
        <h2 className="bk-center__title">Онлайн захиалга түр хаалттай</h2>
        <p className="bk-muted">Удахгүй нээгдэнэ. Одоо цаг авах бол утсаар холбогдоно уу.</p>
      </div>
      <BookingDock>
        <PhoneCopyBar />
      </BookingDock>
    </BookingShell>
  )
}

function BookingLoading() {
  return (
    <BookingShell>
      <div className="bk-flow">
        <div className="bk-flow__main">
          <div className="bk-skeleton" aria-busy="true" aria-label="Ачаалж байна" />
        </div>
      </div>
    </BookingShell>
  )
}

function BookingFailed({ error }: { error: unknown }) {
  const router = useRouter()
  return (
    <BookingShell>
      <div className="bk-center">
        <h2 className="bk-center__title">Ачаалж чадсангүй</h2>
        <p className="bk-muted">{loadFailureHint(error)}</p>
      </div>
      <BookingDock>
        <BookingBar label="Дахин оролдох" onClick={() => void router.invalidate()} />
      </BookingDock>
    </BookingShell>
  )
}
