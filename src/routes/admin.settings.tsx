import { useState } from 'react'
import { createFileRoute, useRouter } from '@tanstack/react-router'
import { BookingLoadFailed } from '~/components/admin-booking'
import { BookingSettings, loadBookingSettings } from '~/components/admin-booking-settings'
import { formatMnt, munguToTugrik, tugrikToMungu } from '~/lib/money'
import { getShopSettings, setShippingRates } from '~/lib/server/admin/admin'
import { COLS, PAGE_HEAD, PAGE_TITLE } from '~/components/admin-bits'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldDescription, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'

/**
 * A section title between cards on one page (Хүргэлт, Цаг захиалга): smaller
 * than the page's h1, with room above it.
 */
const SUBHEAD_CLASS =
  'mt-7 mb-3 text-sm font-semibold tracking-widest text-ink-soft uppercase first-of-type:mt-1'

/**
 * The shop's settings: delivery rates, and the online booking settings
 * (components/admin-booking-settings). Loaded in the browser, as the booking
 * ones come from /api/v1/admin with the admin's cookie.
 */
export const Route = createFileRoute('/admin/settings')({
  ssr: false,
  loader: async () => {
    const [rates, booking] = await Promise.all([getShopSettings(), loadBookingSettings()])
    return { rates, booking }
  },
  errorComponent: BookingLoadFailed,
  component: Settings,
})

/** Whole or fractional tugrik, zero or more; null for blank or anything else. */
function parseTugrik(text: string): number | null {
  if (text.trim() === '') return null
  const tugrik = Number(text)
  if (!Number.isFinite(tugrik)) return null
  if (tugrik < 0) return null
  return tugrik
}

/** The rates as setShippingRates takes them, in mungu. Throws a message. */
function parseRates(feeText: string, thresholdText: string) {
  const feeTugrik = parseTugrik(feeText)
  const thresholdTugrik = parseTugrik(thresholdText)

  if (feeTugrik === null) {
    throw new Error('Хүргэлтийн төлбөр буруу байна')
  }
  if (thresholdTugrik === null) {
    throw new Error('Үнэгүй хүргэлтийн босго буруу байна')
  }

  return {
    fee: tugrikToMungu(feeTugrik),
    freeThreshold: tugrikToMungu(thresholdTugrik),
  }
}

function Settings() {
  const { rates, booking } = Route.useLoaderData()
  const router = useRouter()
  const [fee, setFee] = useState(String(munguToTugrik(rates.fee)))
  const [threshold, setThreshold] = useState(
    String(munguToTugrik(rates.freeThreshold)),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // True from a successful save until the next edit.
  const [saved, setSaved] = useState(false)

  async function save() {
    setError(null)
    setSaved(false)
    setBusy(true)
    try {
      await setShippingRates({ data: parseRates(fee, threshold) })
      setSaved(true)
      await router.invalidate()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Хадгалахад алдаа гарлаа')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <header className={PAGE_HEAD}>
        <div>
          <h1 className={PAGE_TITLE}>Тохиргоо</h1>
        </div>
      </header>

      <h2 className={SUBHEAD_CLASS}>Хүргэлт</h2>
      {error && <Alert className="mb-3">{error}</Alert>}

      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (busy) return
          void save()
        }}
      >
        <Card className="mb-4 p-(--gutter)">
          <div className={COLS}>
            <RateField
              label="Хүргэлтийн төлбөр (₮)"
              value={fee}
              current={rates.fee}
              onChange={(value) => {
                setFee(value)
                setSaved(false)
              }}
            />
            <RateField
              label="Үнэгүй хүргэлтийн босго (₮)"
              value={threshold}
              current={rates.freeThreshold}
              onChange={(value) => {
                setThreshold(value)
                setSaved(false)
              }}
            />
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? 'Хадгалж байна…' : saved ? '✓ Хадгалсан' : 'Хадгалах'}
          </Button>
        </Card>
      </form>

      <h2 className={SUBHEAD_CLASS}>Цаг захиалга</h2>
      <BookingSettings {...booking} />
    </>
  )
}

/** A tugrik amount being edited, with the saved one under it. */
function RateField({
  label,
  value,
  current,
  onChange,
}: {
  label: string
  value: string
  /** The saved amount, in mungu. */
  current: number
  onChange: (value: string) => void
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Input
        value={value}
        inputMode="numeric"
        onChange={(e) => onChange(e.target.value)}
      />
      <FieldDescription>Одоо: {formatMnt(current)}</FieldDescription>
    </Field>
  )
}
