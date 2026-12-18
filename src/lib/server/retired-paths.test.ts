import { describe, expect, it } from 'vitest'
import { retiredPathRedirect } from './retired-paths'

function request(path: string): Request {
  return new Request(`https://three33barber.com${path}`)
}

describe('retiredPathRedirect', () => {
  for (const path of ['/shop', '/shop/', '/shop?utm_source=instagram']) {
    it(`${path} is a 301 to the link page`, () => {
      const response = retiredPathRedirect(request(path))
      expect(response).not.toBeNull()
      expect(response!.status).toBe(301)
      expect(response!.headers.get('location')).toBe('https://three33barber.com/')
    })
  }

  it('stays on the host it was asked on', () => {
    const response = retiredPathRedirect(new Request('http://localhost:3000/shop'))
    expect(response!.headers.get('location')).toBe('http://localhost:3000/')
  })

  for (const path of ['/', '/products', '/booking', '/shopping', '/shop/x', '/products/shop']) {
    it(`${path} is left to the app`, () => {
      expect(retiredPathRedirect(request(path))).toBeNull()
    })
  }
})
