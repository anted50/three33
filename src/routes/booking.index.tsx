import { useState } from 'react'
import type { FormEvent } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { z } from 'zod'
import {
  BookingBar,
  BookingDock,
  BookingShell,
  BookingTitle,
  CENTER,
  CENTER_TITLE,
  FLOW,
  FLOW_STEPS,
  PhoneCopyBar,
  SEC,
  SKELETON,
  SectionHead,
  Steps,
  useIsDesktop,
} from '~/components/booking/shell'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Field, FieldError } from '~/components/ui/field'
import { Input, inputVariants } from '~/components/ui/input'
import { Textarea } from '~/components/ui/textarea'
import { cn } from '~/lib/utils'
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
 * screen; desktop shows service and time side by side.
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
      <div className={FLOW} data-step={step}>
        <div className={FLOW_STEPS}>
          <Steps current={current} />
        </div>
        <div>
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
    <Button variant="link" className="text-2xs text-ink" onClick={onBack}>
      Засах
    </Button>
  )

  return (
    <form id="bk-details" className={SEC} onSubmit={onSubmit} noValidate>
      <BookingTitle className="xl:hidden" onBack={onBack} backLabel="Цаг">
        Таны мэдээлэл
      </BookingTitle>
      <SectionHead n={3} title="Таны мэдээлэл" hint={edit} />

      <div className="xl:hidden">
        <OrderCard
          service={service.name}
          durationMinutes={service.durationMinutes}
          startsAt={time}
          endsAt={endsAt}
          price={null}
          action={edit}
        />
      </div>

      <div className="flex flex-col gap-4 xl:grid xl:grid-cols-2 xl:gap-x-4.5">
        <BookingField label="Нэр" error={errors.name}>
          <Input
            variant="sharp"
            inputSize="md"
            aria-invalid={Boolean(errors.name)}
            value={form.name}
            onChange={(e) => update('name', e.target.value)}
            autoComplete="name"
            maxLength={120}
          />
        </BookingField>
        <BookingField label="Утас" hint="8 оронтой" error={errors.phone}>
          {/* "+976 | 9914 1630": the prefix and the input share one frame. */}
          <span
            className={cn(
              inputVariants({ variant: 'sharp', inputSize: 'md' }),
              'flex items-center gap-2.5',
              errors.phone ? 'border-brand' : 'focus-within:border-ink',
            )}
          >
            <span className="border-r pr-2.5 text-base leading-5 text-muted-foreground">+976</span>
            <input
              className="min-h-11 w-full bg-white p-0 text-lg outline-none"
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={9}
            />
          </span>
        </BookingField>
        <BookingField label="И-мэйл" hint="Баталгаажуулалт энд ирнэ" error={errors.email} wide>
          <Input
            variant="sharp"
            inputSize="md"
            aria-invalid={Boolean(errors.email)}
            type="email"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            autoComplete="email"
            maxLength={255}
          />
        </BookingField>
        <BookingField label="Тэмдэглэл" hint="Заавал биш" wide>
          <Textarea
            variant="sharp"
            className="min-h-17 resize-y"
            value={form.note}
            onChange={(e) => update('note', e.target.value)}
            placeholder="Тэмдэглэл"
            maxLength={500}
            rows={2}
          />
        </BookingField>
      </div>

      {problem === 'hold' && <HoldExists />}
      {problem === 'failed' && (
        <BookingAlert variant="brand-sharp" title="Төлбөр эхлүүлж чадсангүй">
          Цаг тань хадгалагдаагүй. Хэсэг хүлээгээд дахин оролдоно уу.
        </BookingAlert>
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
    <section className={cn(SEC, 'group-data-[step=time]/flow:max-xl:hidden')}>
      <BookingTitle className="xl:hidden">Цаг захиалах</BookingTitle>
      <SectionHead n={1} title="Үйлчилгээ" hint="Үнийг газар дээр төлнө" />
      <ul className="flex flex-col gap-2 xl:grid xl:grid-cols-2">
        {services.map((s) => {
          const on = s.id === selected?.id
          return (
            <li key={s.id}>
              <button
                type="button"
                className="flex h-full w-full items-start gap-3.5 border bg-white p-4 text-left aria-pressed:border-ink xl:hover:border-ink"
                aria-pressed={on}
                onClick={() => onPick(s)}
              >
                <span
                  className={cn(
                    'relative mt-px size-4.5 shrink-0 rounded-full border border-faint',
                    on && 'border-ink after:absolute after:inset-1 after:rounded-full after:bg-ink',
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-base font-semibold">{s.name}</span>
                  {s.description && <span className="text-xs text-muted-foreground">{s.description}</span>}
                  <span className="inline-flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
                    <ClockIcon size={16} />
                    {formatDuration(s.durationMinutes)}
                  </span>
                </span>
                {s.price !== null && <span className="shrink-0 font-semibold">{formatMnt(s.price)}</span>}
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
    <section className={cn(SEC, 'group-data-[step=service]/flow:max-xl:hidden xl:mt-10')}>
      <BookingTitle className="xl:hidden" onBack={onBack} backLabel="Үйлчилгээ">
        Цагаа сонгоно уу
      </BookingTitle>
      {service && (
        <span className="inline-flex items-center gap-2 self-start border px-3 py-2 text-xs xl:hidden [&_svg]:text-muted-foreground">
          <ClockIcon size={20} />
          <b>{service.name}</b>
          <span className="text-muted-foreground">· {formatDuration(service.durationMinutes)}</span>
        </span>
      )}
      <SectionHead n={2} title="Огноо, цаг" hint="Улаанбаатарын цагаар" />
      {!service ? (
        <p className="py-2 leading-relaxed text-muted-foreground">Эхлээд үйлчилгээгээ сонгоно уу.</p>
      ) : open.size === 0 ? (
        <div className="py-2 leading-relaxed">
          <p>Энэ сар цаг алга.</p>
          <p className="text-muted-foreground">
            Утсаар холбогдоно уу: <PhoneCopy />
          </p>
        </div>
      ) : (
        // Desktop: the month calendar beside the day's times.
        <div className="xl:grid xl:grid-cols-[300px_minmax(0,1fr)] xl:items-start xl:gap-5">
          <DayPicker dates={days.map((d) => d.date)} open={open} selected={date} onSelect={onPickDate} />
          <div className="mt-5 flex flex-col gap-4.5 xl:mt-0 xl:gap-3.5">
            {taken && (
              <BookingAlert variant="brand-sharp" title={`${slotTime(taken)} дөнгөж сая захиалагдлаа`}>
                Өөр хүн таныг түрүүлж авлаа. Өөр цаг сонгоно уу.
              </BookingAlert>
            )}
            {date && (
              <>
                {/* The day's heading is desktop's; on a phone the row above says which day. */}
                <h4 className="hidden text-sm font-semibold xl:block">{shortDay(date)}</h4>
                <TimeGrid slots={daySlots} selected={time} onSelect={onPickTime} />
              </>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

const DOCK_ROW = 'flex items-end justify-between gap-3'
const DOCK_CELL = 'flex min-w-0 flex-col'
const DOCK_LABEL = 'text-2xs text-muted-foreground uppercase'
const DOCK_VALUE = 'text-sm font-semibold'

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
      <div className={DOCK_ROW}>
        <div className={DOCK_CELL}>
          <small className={DOCK_LABEL}>Захиалгын төлбөр</small>
          <b className="text-lg font-semibold">{formatMnt(fee)}</b>
        </div>
      </div>
    )
  }
  if (step === 'time' && service && time && endsAt) {
    return (
      <div className={DOCK_ROW}>
        <div className={DOCK_CELL}>
          <small className={DOCK_LABEL}>{dayOf(time)}</small>
          <b className={DOCK_VALUE}>{timeRange(time, endsAt)}</b>
        </div>
        <div className={cn(DOCK_CELL, 'items-end text-right')}>
          <small className={DOCK_LABEL}>{service.name}</small>
          <b className={DOCK_VALUE}>{formatDuration(service.durationMinutes)}</b>
        </div>
      </div>
    )
  }
  if (step === 'service') {
    return (
      <p className="flex gap-2.5 bg-surface px-3 py-2.5 text-xs leading-normal text-ink-soft [&_b]:text-ink [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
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
function BookingField({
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
    <Field className={cn('mb-0 flex flex-col gap-1.5', wide && 'xl:col-span-full')}>
      <span className="flex justify-between gap-3 text-2xs">
        <span className="tracking-widest text-ink-soft uppercase">{label}</span>
        {hint && <span className="text-muted-foreground">{hint}</span>}
      </span>
      {children}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  )
}

/** A boxed message with an icon and title: red for errors, neutral for notices. */
function BookingAlert({
  variant,
  title,
  children,
}: {
  variant: 'brand-sharp' | 'neutral'
  title: string
  children: React.ReactNode
}) {
  return (
    <Alert variant={variant}>
      <InfoIcon size={18} />
      <div className="flex flex-col gap-1">
        <b className="font-semibold">{title}</b>
        <span>{children}</span>
      </div>
    </Alert>
  )
}

/** HOLD_EXISTS: one unpaid booking per phone/email at a time. Point at it. */
function HoldExists() {
  const held = heldBooking()
  return (
    <>
      <BookingAlert variant="neutral" title="Танд төлөгдөөгүй захиалга байна">
        Энэ утас/и-мэйлээр төлбөр хүлээж буй цаг бий. Түүнийгээ төлөх эсвэл хугацаа дуусахыг хүлээнэ үү.
      </BookingAlert>
      {held && (
        <Button asChild variant="light" size="bar">
          <Link to="/booking/$bookingNo" params={{ bookingNo: held.bookingNo }} search={{ t: held.token }}>
            <span>Хадгалсан захиалга руу</span>
          </Link>
        </Button>
      )}
    </>
  )
}

/** No booking fee set: online booking is off. Phone instead. */
function BookingClosed() {
  return (
    <BookingShell>
      <div className={CENTER}>
        <ScissorsIcon size={24} />
        <h2 className={CENTER_TITLE}>Онлайн захиалга түр хаалттай</h2>
        <p className="text-muted-foreground">Удахгүй нээгдэнэ. Одоо цаг авах бол утсаар холбогдоно уу.</p>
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
      <div className={FLOW}>
        <div>
          <div className={SKELETON} aria-busy="true" aria-label="Ачаалж байна" />
        </div>
      </div>
    </BookingShell>
  )
}

function BookingFailed({ error }: { error: unknown }) {
  const router = useRouter()
  return (
    <BookingShell>
      <div className={CENTER}>
        <h2 className={CENTER_TITLE}>Ачаалж чадсангүй</h2>
        <p className="text-muted-foreground">{loadFailureHint(error)}</p>
      </div>
      <BookingDock>
        <BookingBar label="Дахин оролдох" onClick={() => void router.invalidate()} />
      </BookingDock>
    </BookingShell>
  )
}
