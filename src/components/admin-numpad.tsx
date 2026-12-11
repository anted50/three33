import { useEffect, useState } from 'react'
import { assert } from '~/lib/assert'
import { formatMnt, tugrikToMungu } from '~/lib/money'
import { Button } from '~/components/ui/button'
import { Field, FieldLabel } from '~/components/ui/field'
import { Input } from '~/components/ui/input'

/** 10,000,000₮ — the invoice line's own unit-price ceiling, in tugrik. */
const TUGRIK_MAX = 10_000_000

/** No decimal key: both payment providers reject sub-tugrik amounts. */
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'back'] as const
type Key = (typeof KEYS)[number]

/* 56px: comfortable for a thumb at the counter. */
const keyClass =
  'min-h-14 rounded-md border border-border bg-background text-2xl font-semibold hover:bg-surface active:scale-97'

/**
 * Amount entry for a custom invoice line, laid out for a tablet at the
 * counter. Sits inline on the page rather than in a dialog, and resets after
 * each add so several lines can be keyed in a row.
 *
 * With `captureKeys` a physical keyboard works too — digits, Backspace,
 * Enter — as long as focus isn't in some other field on the page.
 */
export function Numpad({
  namePlaceholder,
  submitLabel,
  captureKeys = false,
  onSubmit,
}: {
  namePlaceholder: string
  submitLabel: string
  captureKeys?: boolean
  onSubmit: (value: { tugrik: number; name: string }) => void
}) {
  const [digits, setDigits] = useState('')
  const [name, setName] = useState('')

  const tugrik = digits === '' ? 0 : Number(digits)

  function press(key: Key) {
    setDigits((current) => {
      if (key === 'back') return current.slice(0, -1)
      const next = (current + key).replace(/^0+/, '')
      return Number(next || '0') > TUGRIK_MAX ? current : next
    })
  }

  function submit() {
    if (tugrik <= 0) return
    assert(Number.isInteger(tugrik), 'Numpad: amount is not whole tugrik')
    assert(tugrik <= TUGRIK_MAX, 'Numpad: amount is over the line ceiling')
    onSubmit({ tugrik, name: name.trim() })
    setDigits('')
    setName('')
  }

  useNumpadKeys({ enabled: captureKeys, press, submit })

  return (
    <div className="mx-auto max-w-105">
      <Field className="mb-3">
        <FieldLabel>Нэр</FieldLabel>
        <Input
          value={name}
          maxLength={200}
          placeholder={namePlaceholder}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
          }}
        />
      </Field>

      <output
        className="mb-3 block rounded-md border border-border bg-surface px-3 py-4 text-right text-6xl font-bold tabular-nums data-[empty=true]:text-muted-foreground"
        aria-live="polite"
        data-empty={digits === ''}
      >
        {formatMnt(tugrikToMungu(tugrik))}
      </output>

      <div className="grid grid-cols-3 gap-2">
        {KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className={keyClass}
            aria-label={key === 'back' ? 'Устгах' : undefined}
            onClick={() => press(key)}
          >
            {key === 'back' ? '⌫' : key}
          </button>
        ))}
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-2">
        <Button type="button" variant="outline" disabled={digits === ''} onClick={() => setDigits('')}>
          Цэвэрлэх
        </Button>
        <Button type="button" disabled={tugrik <= 0} onClick={submit}>
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}

/**
 * Lets a physical keyboard drive the numpad: digits, Backspace, Enter.
 *
 * The listener is re-attached on every render, on purpose: `submit` reads the
 * current amount and name, so a listener kept from an earlier render would
 * submit a stale amount.
 */
function useNumpadKeys({
  enabled,
  press,
  submit,
}: {
  enabled: boolean
  press: (key: Key) => void
  submit: () => void
}) {
  useEffect(() => {
    if (!enabled) return
    const handleKeyDown = (event: KeyboardEvent) => {
      // Typing a phone number or a qty elsewhere must not also type here.
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      if (/^\d$/.test(event.key)) press(event.key as Key)
      else if (event.key === 'Backspace') press('back')
      else if (event.key === 'Enter') submit()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  })
}
