import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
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
import { cn } from '~/lib/utils'
import { PhoneCopy } from '~/components/phone-copy'
import { InfoIcon, ScissorsIcon } from '~/components/booking/icons'
import { DayPicker } from '~/components/booking/day-picker'
import { TimeGrid } from '~/components/booking/time-grid'
import { OrderCard, SummaryCard, dayOf } from '~/components/booking/summary'
import type { OrderItem } from '~/components/booking/summary'
import { BookingApiError, bookingApi, faultedTimes, loadFailureHint } from '~/lib/booking/api'
import type { BookableService, SlotDays } from '~/lib/booking/api'
import { BOOKING_ITEMS_MAX } from '~/lib/booking/cart'
import { ARRIVE_LABEL, ARRIVE_NOTE, shortDay, slotTime, todayUb } from '~/lib/booking/calendar'
import { heldBooking, rememberBooking } from '~/lib/booking/held'
import { assert } from '~/lib/assert'
import { formatMnt } from '~/lib/money'

/**
 * Service → times → details, then the QPay fee on /booking/$bookingNo.
 *
 * Like a shop: each time tapped goes into a cart (lib/booking/cart.ts), and
 * each costs one booking fee, paid together. Switching service keeps the
 * cart, so a haircut at 10:00 and a beard trim after it are one booking.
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
  /** The times picked so far, each with its service. */
  cart: z
    .array(z.object({ service: z.uuid(), time: z.iso.datetime({ offset: true }) }))
    .max(BOOKING_ITEMS_MAX)
    .optional()
    .catch(undefined),
  step: z.enum(['service', 'time', 'details']).optional().catch(undefined),
  /** Times someone else took while this customer was filling in the form. */
  taken: z.array(z.iso.datetime({ offset: true })).max(BOOKING_ITEMS_MAX).optional().catch(undefined),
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
}

type FormErrors = Partial<Record<keyof Form, string>>

type Step = 'service' | 'time' | 'details'

/** Mirrors the API's own rules (api/input.ts), so most mistakes never leave the page. */
function validate(form: Form): FormErrors {
  const errors: FormErrors = {}
  if (!form.name.trim()) errors.name = 'Нэрээ оруулна уу'
  if (!/^\d{8}$/.test(form.phone.replace(/\s/g, ''))) errors.phone = '8 оронтой дугаар оруулна уу'
  // Required: the confirmation goes there. Shown as a red field, not words (see the email field).
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errors.email = 'И-мэйл хаяг буруу байна'
  return errors
}

type Slots = SlotDays['days']

function BookingFlow() {
  const { options, slots } = Route.useLoaderData()
  if (options.bookingFee === null) return <BookingClosed />
  return <OpenBookingFlow services={options.services} fee={options.bookingFee} days={slots?.days ?? []} />
}

/** A time in the cart, with its service and where it starts and ends (ms). */
interface Picked {
  service: BookableService
  time: string
  start: number
  end: number
}

const MINUTE_MS = 60_000

/**
 * What the URL picks, checked against what the loader found. The URL may be
 * stale or shared, so each choice counts only if it still exists: a service
 * that is listed, a day in range, and in the cart, times of the service on
 * screen that are free right now (others are checked when booking). Times
 * that overlap one already kept are dropped too.
 */
function selectionOf(services: BookableService[], days: Slots, search: Search) {
  const service = services.find((s) => s.id === search.service) ?? null
  const open = new Set(days.filter((d) => d.slots.length > 0).map((d) => d.date))
  const date = search.date && days.some((d) => d.date === search.date) ? search.date : (days.find((d) => d.slots.length > 0)?.date ?? null)
  const daySlots = days.find((d) => d.date === date)?.slots ?? []
  // Compared as instants: the URL may spell a time differently.
  const free = new Set(days.flatMap((d) => d.slots).map((slot) => new Date(slot).getTime()))

  const cart: Picked[] = []
  for (const entry of search.cart ?? []) {
    const picked = services.find((s) => s.id === entry.service)
    if (!picked) continue
    const start = new Date(entry.time).getTime()
    if (picked.id === service?.id && !free.has(start)) continue
    const end = start + picked.durationMinutes * MINUTE_MS
    if (cart.some((other) => start < other.end && end > other.start)) continue
    cart.push({ service: picked, time: entry.time, start, end })
  }
  cart.sort((a, b) => a.start - b.start)
  assert(cart.length <= BOOKING_ITEMS_MAX, 'the URL schema bounds the cart')

  // Details need a time in the cart; times need a service: fall back to the step that is missing.
  const requested: Step = search.step ?? (service ? 'time' : 'service')
  let step: Step = requested
  if (requested === 'details' && cart.length === 0) step = service ? 'time' : 'service'
  if (step === 'time' && !service) step = 'service'
  if (step === 'details') assert(cart.length > 0, 'the details step is reached only with a time picked')

  return { service, open, date, daySlots, cart, step }
}

/** The cart as the URL keeps it. */
const toSearchCart = (cart: Picked[]) => (cart.length === 0 ? undefined : cart.map((p) => ({ service: p.service.id, time: p.time })))

/**
 * For the service on screen: the times in the cart, and the times that
 * can't be added — they'd run into a picked time, or the cart is full.
 */
function gridState(service: BookableService | null, daySlots: string[], cart: Picked[]) {
  const picked = new Set(cart.filter((p) => p.service.id === service?.id).map((p) => p.start))
  const blocked = new Set<number>()
  if (!service) return { picked, blocked }
  const full = cart.length >= BOOKING_ITEMS_MAX
  for (const slot of daySlots) {
    const start = new Date(slot).getTime()
    if (picked.has(start)) continue
    const end = start + service.durationMinutes * MINUTE_MS
    if (full || cart.some((p) => start < p.end && end > p.start)) blocked.add(start)
  }
  return { picked, blocked }
}

function OpenBookingFlow({ services, fee, days }: { services: BookableService[]; fee: number; days: Slots }) {
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  const desktop = useIsDesktop()
  const { service, open, date, daySlots, cart, step } = selectionOf(services, days, search)
  const grid = gridState(service, daySlots, cart)
  // One booking fee per time: the "product" is the time. The service is paid at the shop.
  const total = fee * cart.length

  /** Choices within a step replace the history entry; moving between steps pushes one. */
  const go = (patch: Partial<Search>, replace = false) =>
    navigate({ search: (prev: Search) => ({ ...prev, ...patch }), replace })

  const booking = useCreateBooking(go)

  // The cart stays: a second service can join the first in one booking.
  const pickService = (s: BookableService) =>
    void go({ service: s.id, date: undefined, taken: undefined, step: desktop ? 'time' : 'service' }, true)

  const remove = (item: Picked) => void go({ cart: toSearchCart(cart.filter((p) => p !== item)), taken: undefined }, true)

  function toggle(slot: string) {
    assert(service, 'times are shown only for a picked service')
    const start = new Date(slot).getTime()
    const inCart = cart.find((p) => p.service.id === service.id && p.start === start)
    if (inCart) return remove(inCart)
    if (grid.blocked.has(start)) return
    const next = [...cart, { service, time: slot, start, end: start + service.durationMinutes * MINUTE_MS }]
    void go({ cart: toSearchCart(next), taken: undefined }, true)
  }

  const items: OrderItem[] = cart.map((p) => ({
    service: p.service.name,
    startsAt: p.time,
    price: p.service.price,
    onRemove: () => remove(p),
  }))

  // Desktop shows service and time together, so it is on step 2 once a service is picked.
  const current = step === 'details' ? 3 : step === 'time' || (desktop && service) ? 2 : 1

  return (
    <BookingShell>
      <div className={FLOW} data-step={step}>
        <div className={FLOW_STEPS}>
          <Steps current={current} />
        </div>
        <div>
          {step === 'details' ? (
            <DetailsStep booking={booking} cart={cart} onBack={() => void go({ step: 'time' })} />
          ) : (
            <>
              <ServiceSection services={services} selected={service} onPick={pickService} />
              <TimeSection
                service={service}
                days={days}
                open={open}
                date={date}
                daySlots={daySlots}
                picked={grid.picked}
                blocked={grid.blocked}
                count={cart.length}
                taken={search.taken}
                onBack={desktop ? undefined : () => void go({ step: 'service' })}
                onPickDate={(d) => void go({ date: d, taken: undefined }, true)}
                onToggle={toggle}
              />
            </>
          )}
        </div>

        <SummaryCard
          items={items}
          fee={total}
          feeEach={fee}
          dock={<StepDock step={step} cart={cart} fee={fee} />}
        >
          <StepBar
            step={step}
            desktop={desktop}
            service={service}
            count={cart.length}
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
  const [form, setForm] = useState<Form>({ name: '', phone: '', email: '' })
  const [errors, setErrors] = useState<FormErrors>({})
  const [problem, setProblem] = useState<'hold' | 'failed' | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function submit(cart: Picked[]) {
    if (submitting) return
    assert(cart.length > 0, 'the details step has a time to book')
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSubmitting(true)
    setProblem(null)
    try {
      const created = await bookingApi.create({
        items: cart.map((p) => ({ serviceId: p.service.id, startsAt: p.time })),
        customerName: form.name.trim(),
        customerPhone: form.phone.replace(/\s/g, ''),
        customerEmail: form.email.trim(),
      })
      rememberBooking({ bookingNo: created.bookingNo, token: created.token, email: form.email.trim().toLowerCase() })
      await navigate({ to: '/booking/$bookingNo', params: { bookingNo: created.bookingNo }, search: { t: created.token } })
    } catch (error) {
      const failure = failureOf(error)
      if (failure === 'failed') console.error('Booking failed', error)
      if (failure === 'slot_gone') {
        // Fresh slots, then back to the times with a note about the lost
        // ones, which leave the cart; the rest stay picked.
        const gone = new Set((error instanceof BookingApiError ? faultedTimes(error) : []).map((t) => new Date(t).getTime()))
        const kept = cart.filter((p) => !gone.has(p.start))
        await router.invalidate()
        await go({ step: 'time', cart: toSearchCart(kept), taken: gone.size > 0 ? cart.filter((p) => gone.has(p.start)).map((p) => p.time) : undefined })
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

function DetailsStep({ booking, cart, onBack }: { booking: BookingForm; cart: Picked[]; onBack: () => void }) {
  const { form, update, errors, problem } = booking

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void booking.submit(cart)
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
          items={cart.map((p) => ({ service: p.service.name, startsAt: p.time, price: p.service.price }))}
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
          {/* "+976 | 9980 8503": the prefix and the input share one frame. */}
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
        {/* No error text: the placeholder shows the shape, and a wrong one just glows red until it is right. */}
        <BookingField label="И-мэйл" wide>
          <Input
            variant="sharp"
            inputSize="md"
            className="aria-invalid:ring-1 aria-invalid:ring-brand aria-invalid:ring-inset"
            aria-invalid={Boolean(errors.email)}
            required
            type="email"
            placeholder="name@example.com"
            value={form.email}
            onChange={(e) => update('email', e.target.value)}
            autoComplete="email"
            maxLength={255}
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
  picked,
  blocked,
  count,
  taken,
  onBack,
  onPickDate,
  onToggle,
}: {
  service: BookableService | null
  days: Slots
  open: Set<string>
  date: string | null
  daySlots: string[]
  picked: Set<number>
  blocked: Set<number>
  /** Times in the cart, of any service. */
  count: number
  taken: string[] | undefined
  onBack: (() => void) | undefined
  onPickDate: (date: string) => void
  onToggle: (slot: string) => void
}) {
  return (
    <section className={cn(SEC, 'group-data-[step=service]/flow:max-xl:hidden xl:mt-10')}>
      <BookingTitle className="xl:hidden" onBack={onBack} backLabel="Үйлчилгээ">
        Цагаа сонгоно уу
      </BookingTitle>
      {service && (
        <span className="inline-flex items-center gap-2 self-start border px-3 py-2 text-xs xl:hidden [&_svg]:text-muted-foreground">
          <ScissorsIcon size={20} />
          <b>{service.name}</b>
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
            {taken && taken.length > 0 && (
              <BookingAlert variant="brand-sharp" title={`${taken.map(slotTime).join(', ')} дөнгөж сая захиалагдлаа`}>
                Өөр хүн таныг түрүүлж авлаа. Өөр цаг сонгоно уу.
              </BookingAlert>
            )}
            <p className="text-xs text-muted-foreground">
              {count >= BOOKING_ITEMS_MAX
                ? `Нэг захиалгад ${BOOKING_ITEMS_MAX} хүртэл цаг сонгоно.`
                : `Хэд хэдэн цаг сонгож болно, ${BOOKING_ITEMS_MAX} хүртэл.`}
            </p>
            {date && (
              <>
                {/* The day's heading is desktop's; on a phone the row above says which day. */}
                <h4 className="hidden text-sm font-semibold xl:block">{shortDay(date)}</h4>
                <TimeGrid slots={daySlots} picked={picked} blocked={blocked} onToggle={onToggle} />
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

/** The line above the phone's button: the fee note, then the picked times, then the fee. */
function StepDock({ step, cart, fee }: { step: Step; cart: Picked[]; fee: number }) {
  const total = fee * cart.length
  if (step === 'details') {
    return (
      <div className={DOCK_ROW}>
        <div className={DOCK_CELL}>
          <small className={DOCK_LABEL}>Захиалгын төлбөр{cart.length > 1 ? ` · ${cart.length} цаг` : ''}</small>
          <b className="text-lg font-semibold">{formatMnt(total)}</b>
        </div>
      </div>
    )
  }
  if (step === 'time' && cart.length > 0) {
    const first = cart[0]!
    return (
      <div className={DOCK_ROW}>
        <div className={DOCK_CELL}>
          <small className={DOCK_LABEL}>{cart.length === 1 ? dayOf(first.time) : 'Сонгосон'}</small>
          <b className={DOCK_VALUE}>{cart.length === 1 ? slotTime(first.time) : `${cart.length} цаг`}</b>
        </div>
        <div className={cn(DOCK_CELL, 'items-end text-right')}>
          <small className={DOCK_LABEL}>{cart.length === 1 ? ARRIVE_LABEL : 'Урьдчилгаа'}</small>
          <b className={DOCK_VALUE}>{cart.length === 1 ? ARRIVE_NOTE : formatMnt(total)}</b>
        </div>
      </div>
    )
  }
  if (step === 'service') {
    return (
      <FeeLine>
        Цаг бүрд урьдчилгаа <b>{formatMnt(fee)}</b> төлнө. Үйлчилгээний үнийг газар дээр төлнө.
      </FeeLine>
    )
  }
  return null
}

/** A grey line with an info mark: what the fee is, on the first step. */
function FeeLine({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2.5 bg-surface px-3 py-2.5 text-xs leading-normal text-ink-soft [&_b]:text-ink [&_svg]:shrink-0 [&_svg]:text-muted-foreground">
      <InfoIcon />
      <span>{children}</span>
    </p>
  )
}

/** The button: submit on details, otherwise on to the next step. */
function StepBar({
  step,
  desktop,
  service,
  count,
  submitting,
  onNext,
}: {
  step: Step
  desktop: boolean
  service: BookableService | null
  /** Times in the cart. */
  count: number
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
  return <BookingBar key="to-details" label="Үргэлжлүүлэх" arrow disabled={count === 0} onClick={() => onNext('details')} />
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
