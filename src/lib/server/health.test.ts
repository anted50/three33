import { describe, expect, it } from 'vitest'
import { healthResponse } from './health'

/**
 * The status-check contract the Atelier hub and load balancers script
 * against: exact status, body and headers per method on both paths, and
 * null (hand on to the app) for everything that is not a status check.
 */

const PATHS = ['/livez', '/readyz'] as const

function request(path: string, method = 'GET', host = 'three33barber.com'): Request {
  return new Request(`https://${host}${path}`, { method })
}

describe('healthResponse', () => {
  for (const path of PATHS) {
    it(`${path}: GET is 200 ok, plain text, never cached`, async () => {
      const response = healthResponse(request(path))
      expect(response).not.toBeNull()
      expect(response!.status).toBe(200)
      expect(response!.headers.get('content-type')).toBe('text/plain; charset=utf-8')
      expect(response!.headers.get('cache-control')).toBe('no-store')
      expect(response!.headers.get('location')).toBeNull()
      expect(await response!.text()).toBe('ok')
    })

    it(`${path}: HEAD is 200 with no body`, async () => {
      const response = healthResponse(request(path, 'HEAD'))
      expect(response!.status).toBe(200)
      expect(response!.headers.get('cache-control')).toBe('no-store')
      expect(response!.body).toBeNull()
    })

    it(`${path}: other methods are 405 with Allow`, () => {
      for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
        const response = healthResponse(request(path, method))
        expect(response!.status).toBe(405)
        expect(response!.headers.get('allow')).toBe('GET, HEAD')
      }
    })

    it(`${path}: answered on www too, with no redirect`, () => {
      const response = healthResponse(request(path, 'GET', 'www.three33barber.com'))
      expect(response!.status).toBe(200)
      expect(response!.headers.get('location')).toBeNull()
    })

    it(`${path}: a query string does not change the answer`, () => {
      expect(healthResponse(request(`${path}?probe=1`))!.status).toBe(200)
    })
  }

  it('leaves every other path to the app', () => {
    for (const path of ['/', '/livez/', '/readyz/x', '/LIVEZ', '/healthz', '/api/v1/livez', '/livezz']) {
      expect(healthResponse(request(path))).toBeNull()
    }
  })
})
