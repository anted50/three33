import { useEffect, useState } from 'react'
import { useRouter } from '@tanstack/react-router'
import { pushState, sendTest, turnOff, turnOn } from '~/lib/admin-push'
import type { PushState } from '~/lib/admin-push'
import { adminBookingApi } from '~/lib/booking/admin-api'
import { HOLD_MINUTES_CHOICES } from '~/lib/booking/hold-time'
import type { HoldMinutes } from '~/lib/booking/hold-time'
import { REMINDER_MINUTES_CHOICES } from '~/lib/booking/reminder'
import type { ReminderMinutes } from '~/lib/booking/reminder'
import { SLOT_STEP_CHOICES } from '~/lib/booking/slot-step'
import type { SlotStep } from '~/lib/booking/slot-step'
import { formatMnt, munguToTugrik, tugrikToMungu } from '~/lib/money'
import { NOTE } from '~/components/admin-bits'
import {
  segButtonClass,
  segClass,
  sideActionsClass,
  sideButtonClass,
  sideHeadClass,
  sidePaddedAlertClass,
  sidePanelClass,
} from '~/components/admin-booking'
import { Alert } from '~/components/ui/alert'
import { Badge } from '~/components/ui/badge'
import { Button } from '~/components/ui/button'
import { Card, CardTitle } from '~/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { cn } from '~/lib/utils'

/**
 * The online booking settings on the admin's Тохиргоо page: the fee, the
 * gap between start times, how long a customer has to pay, and this
 * device's notifications with the reminder lead time. Read from the
 * browser through /api/v1/admin (adminBookingApi), with the admin's cookie.
 */

export interface BookingSettingsData {
  bookingFee: number | null
  slotStep: SlotStep
  holdMinutes: HoldMinutes
  reminderMinutes: ReminderMinutes
}

/** Browser only: the API path is relative, and the admin's cookie rides along. */
export async function loadBookingSettings(): Promise<BookingSettingsData> {
  const [fee, step, hold, reminder] = await Promise.all([
    adminBookingApi.bookingFee(),
    adminBookingApi.slotStep(),
    adminBookingApi.holdMinutes(),
    adminBookingApi.reminderMinutes(),
  ])
  return { bookingFee: fee.bookingFee, slotStep: step.slotStep, holdMinutes: hold.holdMinutes, reminderMinutes: reminder.reminderMinutes }
}

export function BookingSettings({ bookingFee, slotStep, holdMinutes, reminderMinutes }: BookingSettingsData) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <BookingFeeCard bookingFee={bookingFee} />
      <SlotStepCard slotStep={slotStep} />
      <HoldMinutesCard holdMinutes={holdMinutes} />
      <NotificationsCard reminderMinutes={reminderMinutes} />
    </div>
  )
}

/** The settings cards stack in one narrow column: a lone field and a button need no more. */
const sideCardClass = cn(sidePanelClass, 'max-w-130')

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

/** Tugrik as typed → mungu, or undefined when it isn't a whole, non-negative amount. */
function parseTugrik(value: string): number | undefined {
  const n = Number(value.replace(/[,\s₮]/g, ''))
  return value.trim() !== '' && Number.isInteger(n) && n >= 0 ? tugrikToMungu(n) : undefined
}

/**
 * What a customer pays through QPay to confirm a booking. Until it's set,
 * online booking is off; a change applies to new bookings only.
 */
function BookingFeeCard({ bookingFee }: { bookingFee: number | null }) {
  const router = useRouter()
  const [value, setValue] = useState(bookingFee === null ? '' : String(munguToTugrik(bookingFee)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    setSaved(false)
    const mungu = parseTugrik(value)
    if (mungu === undefined || mungu < 100) return setError('Дор хаяж 1₮, бүхэл тоо')
    setBusy(true)
    try {
      await adminBookingApi.setBookingFee(mungu)
      setSaved(true)
      await router.invalidate()
    } catch (err) {
      setError(errorText(err, 'Хадгалахад алдаа гарлаа'))
    } finally {
      setBusy(false)
    }
  }

  function edit(text: string) {
    setValue(text)
    // "Saved" is about what is in the field; an edit since is not saved yet.
    setSaved(false)
  }

  return (
    <Card className={sideCardClass}>
      <form onSubmit={submit}>
        <div className={sideHeadClass}>
          <CardTitle>Захиалгын төлбөр</CardTitle>
          {bookingFee === null ? (
            <Badge tone="muted" className="text-center tabular-nums">
              Онлайн захиалга хаалттай
            </Badge>
          ) : (
            <Badge tone="ok" className="text-center tabular-nums">
              Онлайн захиалга нээлттэй
            </Badge>
          )}
        </div>

        <Field>
          <FieldLabel>QPay-р урьдчилж төлөх дүн (₮)</FieldLabel>
          <Input value={value} inputMode="numeric" onChange={(e) => edit(e.target.value)} />
          <FieldDescription>{bookingFee === null ? 'Тохируулаагүй. Онлайн захиалга хаалттай байна.' : `Одоо: ${formatMnt(bookingFee)}`}</FieldDescription>
        </Field>
        <p className={NOTE}>Шинэ захиалгад үйлчилнө. Өмнөх захиалгууд төлсөн дүнгээ хадгална. Урьдчилгаа буцаагдахгүй.</p>

        {error && <Alert className={sidePaddedAlertClass}>{error}</Alert>}

        <Button type="submit" disabled={busy}>
          {busy ? 'Хадгалж байна…' : saved ? '✓ Хадгалсан' : 'Хадгалах'}
        </Button>
      </form>
    </Card>
  )
}

/**
 * Minutes between the start times customers are offered: 10:00, 10:15… at
 * 15; 10:00, 10:45… at 45. The booking page uses it on its next load.
 */
function SlotStepCard({ slotStep }: { slotStep: SlotStep }) {
  return (
    <MinutesCard
      title="Цагийн завсар"
      choices={SLOT_STEP_CHOICES}
      current={slotStep}
      save={adminBookingApi.setSlotStep}
      note={`${stepExample(slotStep)} Хэрэглэгчийн сонгох эхлэх цагуудын хоорондох зай. Өмнөх захиалгууд хэвээр үлдэнэ.`}
    />
  )
}

/**
 * How long a customer has to pay the booking fee before the time is let go.
 * Applies to new holds; one already waiting keeps its deadline.
 */
function HoldMinutesCard({ holdMinutes }: { holdMinutes: HoldMinutes }) {
  return (
    <MinutesCard
      title="Төлөх хугацаа"
      choices={HOLD_MINUTES_CHOICES}
      current={holdMinutes}
      save={adminBookingApi.setHoldMinutes}
      note="Хэрэглэгч урьдчилгаагаа энэ хугацаанд төлөөгүй бол цаг нь чөлөөлөгдөнө. Шинэ захиалгад үйлчилнө. Хугацаа дууссаны дараа орж ирсэн төлбөрийг систем шалгаж баталгаажуулна."
    />
  )
}

/** A card with one row of minute choices, saved on tap like a toggle. */
function MinutesCard<T extends number>({
  title,
  choices,
  current,
  save,
  note,
}: {
  title: string
  choices: readonly T[]
  current: T
  save: (minutes: T) => Promise<unknown>
  note: string
}) {
  const router = useRouter()
  const [busy, setBusy] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function choose(minutes: T) {
    if (minutes === current || busy !== null) return
    setError(null)
    setBusy(minutes)
    try {
      await save(minutes)
      await router.invalidate()
    } catch (err) {
      setError(errorText(err, 'Хадгалахад алдаа гарлаа'))
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card className={sideCardClass}>
      <div className={sideHeadClass}>
        <CardTitle>{title}</CardTitle>
      </div>
      <div className={segClass} role="radiogroup" aria-label={title}>
        {choices.map((minutes) => (
          <button
            key={minutes}
            type="button"
            role="radio"
            aria-checked={minutes === current}
            data-active={minutes === current}
            className={segButtonClass}
            disabled={busy !== null}
            onClick={() => void choose(minutes)}
          >
            {busy === minutes ? '…' : `${minutes} мин`}
          </button>
        ))}
      </div>
      <p className={NOTE}>{note}</p>
      {error && <Alert className={sidePaddedAlertClass}>{error}</Alert>}
    </Card>
  )
}

/** "10:00, 10:45, 11:30…" — what the current gap looks like on the booking page. */
function stepExample(step: SlotStep): string {
  const times = [0, 1, 2].map((i) => {
    const minutes = 10 * 60 + i * step
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
  })
  return `${times.join(', ')}…`
}

/** What the card says for each state of this device. */
const PUSH_TEXT: Record<PushState, string> = {
  unsupported: 'Энэ хөтөч мэдэгдэл хүлээн авах боломжгүй.',
  'needs-install':
    'iPad дээр: Safari-д Share (дөрвөлжин сум) → "Add to Home Screen" дарж, үүссэн Three33 Admin дүрсээр нээгээд энд буцаж ирнэ үү.',
  'not-configured': 'Сервер дээр мэдэгдлийн түлхүүр (VAPID) тохируулаагүй байна.',
  blocked: 'Мэдэгдлийг хориглосон байна. Төхөөрөмжийн Settings → Notifications → Three33 Admin хэсгээс зөвшөөрнө үү.',
  off: 'Энэ төхөөрөмж дээр мэдэгдэл унтраастай.',
  on: 'Энэ төхөөрөмж дээр мэдэгдэл ирнэ.',
}

/**
 * Notifications on this device: new paid bookings and the next client's
 * reminder (lib/admin-push.ts). Per device, so each iPad or phone turns
 * them on for itself; the reminder lead time is shared.
 */
function NotificationsCard({ reminderMinutes }: { reminderMinutes: ReminderMinutes }) {
  const [state, setState] = useState<PushState | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let live = true
    pushState()
      .then((s) => live && setState(s))
      .catch((err: unknown) => live && setNote({ kind: 'error', text: errorText(err, 'Төлөв шалгаж чадсангүй') }))
    return () => {
      live = false
    }
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNote(null)
    try {
      await action()
    } catch (err) {
      setNote({ kind: 'error', text: errorText(err, 'Алдаа гарлаа') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Card className={sideCardClass}>
        <div className={sideHeadClass}>
          <CardTitle>Мэдэгдэл</CardTitle>
          {state === 'on' && (
            <Badge tone="ok" className="text-center tabular-nums">
              Асаалттай
            </Badge>
          )}
        </div>
        <p className={NOTE}>
          Шинэ захиалга төлөгдөхөд болон дараагийн үйлчлүүлэгч ирэхээс өмнө энэ төхөөрөмж рүү мэдэгдэл ирнэ.
        </p>
        <p className="mt-2 mb-3 text-xs leading-normal">{state ? PUSH_TEXT[state] : 'Шалгаж байна…'}</p>

        {state === 'off' && (
          <Button type="button" disabled={busy} onClick={() => void run(async () => setState(await turnOn()))}>
            {busy ? 'Асааж байна…' : 'Мэдэгдэл асаах'}
          </Button>
        )}
        {state === 'on' && (
          <div className={sideActionsClass}>
            <Button
              type="button"
              className={sideButtonClass}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const delivered = await sendTest()
                  setNote(delivered ? { kind: 'ok', text: 'Туршилтын мэдэгдэл илгээлээ.' } : { kind: 'error', text: 'Илгээж чадсангүй. Дахин асааж үзнэ үү.' })
                })
              }
            >
              Туршиж үзэх
            </Button>
            <Button
              type="button"
              variant="outline"
              className={sideButtonClass}
              disabled={busy}
              onClick={() => void run(async () => setState(await turnOff()))}
            >
              Унтраах
            </Button>
          </div>
        )}
        {note && (note.kind === 'error' ? <Alert className={sidePaddedAlertClass}>{note.text}</Alert> : <p className={NOTE}>{note.text}</p>)}
      </Card>

      <MinutesCard
        title="Сануулах хугацаа"
        choices={REMINDER_MINUTES_CHOICES}
        current={reminderMinutes}
        save={adminBookingApi.setReminderMinutes}
        note="Дараагийн үйлчлүүлэгчийн цаг эхлэхээс хэдэн минутын өмнө мэдэгдэл ирэх вэ. Хамгийн ихдээ 5 минутын зөрүүтэй ирнэ."
      />
    </>
  )
}
