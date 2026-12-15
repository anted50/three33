import { describe, expect, it } from 'vitest'
import { checkoutInput } from './create'

describe('checkout input', () => {
  const base = { phone: '99141630', email: '', address: 'Сүхбаатар дүүрэг, 3-р хороо' }

  // The Тэмдэглэл field is optional: no field, an empty one, or text up to 500 characters.
  it('takes an optional note, trimmed', () => {
    expect(checkoutInput.parse(base).note).toBeUndefined()
    expect(checkoutInput.parse({ ...base, note: '   ' }).note).toBe('')
    expect(checkoutInput.parse({ ...base, note: '  Бэлэг боож өгнө үү ' }).note).toBe('Бэлэг боож өгнө үү')
  })

  it('refuses a note past 500 characters', () => {
    expect(checkoutInput.safeParse({ ...base, note: 'а'.repeat(500) }).success).toBe(true)
    expect(checkoutInput.safeParse({ ...base, note: 'а'.repeat(501) }).success).toBe(false)
  })
})
