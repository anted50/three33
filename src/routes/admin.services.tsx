import { useState } from 'react'
import { createFileRoute, Link, useRouter } from '@tanstack/react-router'
import { COLS, HINT, MUTED, PAGE_HEAD, PAGE_TITLE } from '~/components/admin-bits'
import { BookingLoadFailed, actionsClass } from '~/components/admin-booking'
import { Alert } from '~/components/ui/alert'
import { Button } from '~/components/ui/button'
import { Card } from '~/components/ui/card'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '~/components/ui/table'
import { cn } from '~/lib/utils'
import { clearValidity, localizeValidity } from '~/lib/form-messages'
import { adminBookingApi } from '~/lib/booking/admin-api'
import type { AdminService, ServiceInput } from '~/lib/booking/admin-api'
import { formatDuration } from '~/lib/booking/calendar'
import { formatMnt, munguToTugrik, tugrikToMungu } from '~/lib/money'

/**
 * What can be booked. The booking settings (fee, start-time gap, payment
 * time, notifications) live on Тохиргоо (components/admin-booking-settings).
 *
 * Same shape as Ангилал: rows edit inline, adding is a collapsed form. There
 * is no delete — a service is turned off instead, so past bookings keep a
 * real row to point at (and keep the name and length they were booked with).
 */
export const Route = createFileRoute('/admin/services')({
  // Reads /api/v1/admin from the browser, with the admin's session cookie.
  ssr: false,
  loader: async () => ({ services: await adminBookingApi.services() }),
  errorComponent: BookingLoadFailed,
  component: Services,
})

const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

// The API's limits (serviceInput in server/booking/services.ts), checked here
// first so the admin reads them in Mongolian.
const isDurationMinutes = (minutes: number) => Number.isInteger(minutes) && minutes >= 5 && minutes <= 600
const isSortOrder = (sortOrder: number) => Number.isInteger(sortOrder) && sortOrder >= 0 && sortOrder <= 10_000

function Services() {
  const { services } = Route.useLoaderData()

  return (
    <>
      <header className={PAGE_HEAD}>
        <div>
          <h1 className={PAGE_TITLE}>Үйлчилгээ</h1>
          <p className={MUTED}>
            Хэрэглэгч онлайнаар захиалах үйлчилгээ, хугацаа, үнэ. Захиалгын төлбөр, мэдэгдэл зэрэг тохиргоо{' '}
            <Link to="/admin/settings">Тохиргоо</Link> хэсэгт байна.
          </p>
        </div>
      </header>

      {/* Full width: seven editable columns don't fit beside a side panel. */}
      <div className="grid grid-cols-1 gap-4">
        <Card>
          {/* Seven inputs are too many to edit beside the sidebar until
              1100px, so below that each service is a stacked form. From
              there fixed columns, so the inputs fill their cell instead of
              pushing the save button out of the card; the button's column a
              fixed 120px (its label's width), the description what is left. */}
          <Table stackBelow="2xl" className="2xl:table-fixed">
            <TableHeader>
              <TableRow>
                <TableHead className="2xl:w-1/5">Нэр</TableHead>
                <TableHead>Тайлбар</TableHead>
                <TableHead className="2xl:w-11/100">Хугацаа (мин)</TableHead>
                <TableHead className="2xl:w-12/100">Үнэ (₮)</TableHead>
                <TableHead className="2xl:w-8/100">Эрэмбэ</TableHead>
                <TableHead className="2xl:w-9/100">Идэвхтэй</TableHead>
                <TableHead className="2xl:w-30" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className={MUTED}>
                    Үйлчилгээ алга. Доороос нэмнэ үү.
                  </TableCell>
                </TableRow>
              )}
              {services.map((service) => (
                <ServiceRow key={service.id} service={service} />
              ))}
            </TableBody>
          </Table>
          <AddServiceForm nextSortOrder={services.reduce((max, s) => Math.max(max, s.sortOrder + 1), 0)} />
        </Card>
      </div>
    </>
  )
}

/** Tugrik as typed → mungu, or undefined when it isn't a whole, non-negative amount. */
function parseTugrik(value: string): number | undefined {
  const n = Number(value.replace(/[,\s₮]/g, ''))
  return value.trim() !== '' && Number.isInteger(n) && n >= 0 ? tugrikToMungu(n) : undefined
}

/** The price field: empty is "not shown" (null); undefined when typed wrong. */
const parsePrice = (value: string) => (value.trim() === '' ? null : parseTugrik(value))

interface ServiceFields {
  name: string
  description: string
  minutes: string
  price: string
  sortOrder: string
}

/**
 * The row's edits as a PATCH: only what differs from the saved service. A
 * price typed wrong stays in it as `undefined`, so the row counts as edited
 * and patchError refuses it, instead of the edit silently doing nothing.
 */
function editedPatch(service: AdminService, fields: ServiceFields): Partial<ServiceInput> {
  const patch: Partial<ServiceInput> = {}
  const name = fields.name.trim()
  const description = fields.description.trim() || null
  const price = parsePrice(fields.price)
  if (name !== service.name) patch.name = name
  if (description !== service.description) patch.description = description
  if (fields.minutes !== String(service.durationMinutes)) patch.durationMinutes = Number(fields.minutes)
  if (price !== service.price) patch.price = price
  if (fields.sortOrder !== String(service.sortOrder)) patch.sortOrder = Number(fields.sortOrder)
  return patch
}

/** Why a patch can't be sent, or null. */
function patchError(patch: Partial<ServiceInput>): string | null {
  if (patch.name === '') return 'Нэр хоосон байна'
  if (patch.durationMinutes !== undefined && !isDurationMinutes(patch.durationMinutes)) return 'Хугацаа 5–600 минут'
  if ('price' in patch && patch.price === undefined) return 'Үнэ буруу байна'
  if (patch.sortOrder !== undefined && !isSortOrder(patch.sortOrder)) return 'Эрэмбэ буруу байна'
  return null
}

function ServiceRow({ service }: { service: AdminService }) {
  const router = useRouter()
  const [name, setName] = useState(service.name)
  const [description, setDescription] = useState(service.description ?? '')
  const [minutes, setMinutes] = useState(String(service.durationMinutes))
  const [price, setPrice] = useState(service.price === null ? '' : String(munguToTugrik(service.price)))
  const [sortOrder, setSortOrder] = useState(String(service.sortOrder))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const patch = editedPatch(service, { name, description, minutes, price, sortOrder })
  const edited = Object.keys(patch).length > 0

  async function save(changes: Partial<ServiceInput>) {
    setError(null)
    const problem = patchError(changes)
    if (problem !== null) {
      setError(problem)
      return
    }
    setBusy(true)
    try {
      await adminBookingApi.updateService(service.id, changes)
      await router.invalidate()
    } catch (err) {
      setError(errorText(err, 'Хадгалахад алдаа гарлаа'))
    } finally {
      setBusy(false)
    }
  }

  /* 36px, the admin's compact control height: the same as the small save
     button and the icon buttons that share a row. A switched-off service's
     fields are greyed. */
  const cellInput = cn('px-2 tabular-nums', !service.isActive && 'text-muted-foreground')

  return (
    <>
      <TableRow data-inactive={!service.isActive}>
        <TableCell label="Нэр" full>
          <Input inputSize="sm" className={cellInput} value={name} onChange={(e) => setName(e.target.value)} aria-label="Нэр" />
        </TableCell>
        <TableCell label="Тайлбар" full>
          <Input inputSize="sm" className={cellInput} value={description} onChange={(e) => setDescription(e.target.value)} aria-label="Тайлбар" placeholder="—" />
        </TableCell>
        <TableCell label="Хугацаа (мин)">
          <Input inputSize="sm" className={cellInput} value={minutes} inputMode="numeric" size={4} onChange={(e) => setMinutes(e.target.value)} aria-label="Хугацаа" />
          <div className={HINT}>{Number(minutes) > 0 ? formatDuration(Number(minutes)) : ''}</div>
        </TableCell>
        <TableCell label="Үнэ (₮)">
          <Input inputSize="sm" className={cellInput} value={price} inputMode="numeric" size={8} onChange={(e) => setPrice(e.target.value)} aria-label="Үнэ" placeholder="—" />
        </TableCell>
        <TableCell label="Эрэмбэ">
          <Input inputSize="sm" className={cellInput} value={sortOrder} inputMode="numeric" size={3} onChange={(e) => setSortOrder(e.target.value)} aria-label="Эрэмбэ" />
        </TableCell>
        <TableCell label="Идэвхтэй">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-sm">
            <input type="checkbox" checked={service.isActive} disabled={busy} onChange={(e) => save({ isActive: e.target.checked })} />
            <span>{service.isActive ? 'Тийм' : 'Үгүй'}</span>
          </label>
        </TableCell>
        <TableCell full className="text-right">
          <Button type="button" size="sm" disabled={!edited || busy} onClick={() => save(patch)}>
            {busy ? '…' : 'Хадгалах'}
          </Button>
        </TableCell>
      </TableRow>
      {error && (
        <TableRow>
          <TableCell colSpan={7}>
            <Alert className="mb-3">{error}</Alert>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

/** The add form's tinted box (the product forms' variant rows look the same). */
const varRowClass = 'mb-4 rounded-md border border-border bg-surface-2 p-4'

type NewService = { name: string; description: string; minutes: string; price: string }

const newServiceEmpty: NewService = { name: '', description: '', minutes: '45', price: '' }

function AddServiceForm({ nextSortOrder }: { nextSortOrder: number }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<NewService>(newServiceEmpty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setError(null)
    const name = draft.name.trim()
    const durationMinutes = Number(draft.minutes)
    const price = parsePrice(draft.price)
    // `required` lets a name of only spaces through; the API would refuse it.
    if (name === '') return setError('Нэр хоосон байна')
    if (!isDurationMinutes(durationMinutes)) return setError('Хугацаа 5–600 минут')
    if (price === undefined) return setError('Үнэ буруу байна')
    setBusy(true)
    try {
      await adminBookingApi.createService({ name, description: draft.description.trim() || null, durationMinutes, price, sortOrder: nextSortOrder })
      await router.invalidate()
      // The length is kept: the next service is usually about as long.
      setDraft((current) => ({ ...newServiceEmpty, minutes: current.minutes }))
      setOpen(false)
    } catch (err) {
      setError(errorText(err, 'Хадгалахад алдаа гарлаа'))
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <div className="p-(--gutter)">
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          + Үйлчилгээ нэмэх
        </Button>
      </div>
    )
  }

  return (
    <div className="p-(--gutter)">
      <form className={varRowClass} onInvalidCapture={localizeValidity} onInput={clearValidity} onSubmit={submit}>
        <NewServiceFields draft={draft} onChange={(fields) => setDraft((current) => ({ ...current, ...fields }))} />

        {error && <Alert className="mb-3">{error}</Alert>}

        <div className={actionsClass}>
          <Button type="submit" size="sm" disabled={busy}>
            {busy ? 'Хадгалж байна…' : 'Үйлчилгээ нэмэх'}
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>
            Цуцлах
          </Button>
        </div>
      </form>
    </div>
  )
}

function NewServiceFields({ draft, onChange }: { draft: NewService; onChange: (fields: Partial<NewService>) => void }) {
  return (
    <>
      <div className={COLS}>
        <Field>
          <FieldLabel>Нэр</FieldLabel>
          <Input value={draft.name} required maxLength={120} onChange={(e) => onChange({ name: e.target.value })} placeholder="Үс засалт" />
        </Field>
        <Field>
          <FieldLabel>Тайлбар (заавал биш)</FieldLabel>
          <Input value={draft.description} maxLength={2000} onChange={(e) => onChange({ description: e.target.value })} />
        </Field>
      </div>
      <div className={COLS}>
        <Field>
          <FieldLabel>Хугацаа (минут)</FieldLabel>
          <Input value={draft.minutes} required inputMode="numeric" onChange={(e) => onChange({ minutes: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel>Үнэ (₮, газар дээр төлнө, заавал биш)</FieldLabel>
          <Input value={draft.price} inputMode="numeric" onChange={(e) => onChange({ price: e.target.value })} />
        </Field>
      </div>
    </>
  )
}
