import { describe, expect, it } from 'vitest'
import { canonicalOriginRedirect } from './canonical-origin'

function location(response: Response | null): string | null {
  return response === null ? null : response.headers.get('location')
}

describe('canonicalOriginRedirect', () => {
  it('sends plain HTTP to HTTPS, keeping path and query', () => {
    const response = canonicalOriginRedirect(new Request('http://three33barber.com/booking?step=2'))
    expect(response!.status).toBe(301)
    expect(location(response)).toBe('https://three33barber.com/booking?step=2')
  })

  it('sends www to the apex', () => {
    const response = canonicalOriginRedirect(new Request('https://www.three33barber.com/products'))
    expect(response!.status).toBe(301)
    expect(location(response)).toBe('https://three33barber.com/products')
  })

  it('fixes both in one hop', () => {
    const response = canonicalOriginRedirect(new Request('http://www.three33barber.com/'))
    expect(location(response)).toBe('https://three33barber.com/')
  })

  it('covers staging too', () => {
    const response = canonicalOriginRedirect(new Request('http://staging.three33barber.com/'))
    expect(location(response)).toBe('https://staging.three33barber.com/')
  })

  it('keeps the method for a POST: 308, not 301', () => {
    const response = canonicalOriginRedirect(
      new Request('http://three33barber.com/api/v1/public/bookings', { method: 'POST', body: '{}' }),
    )
    expect(response!.status).toBe(308)
    expect(location(response)).toBe('https://three33barber.com/api/v1/public/bookings')
  })

  it('HEAD is a 301 like GET', () => {
    const response = canonicalOriginRedirect(new Request('http://three33barber.com/', { method: 'HEAD' }))
    expect(response!.status).toBe(301)
  })

  for (const url of ['https://three33barber.com/', 'https://staging.three33barber.com/booking']) {
    it(`${url} is left to the app`, () => {
      expect(canonicalOriginRedirect(new Request(url))).toBeNull()
    })
  }

  for (const url of [
    'http://localhost:3000/',
    'http://127.0.0.1:8787/booking',
    'http://[::1]:5173/',
    'http://three33.localhost/',
  ]) {
    it(`${url} (local development) is left alone`, () => {
      expect(canonicalOriginRedirect(new Request(url))).toBeNull()
    })
  }
})
