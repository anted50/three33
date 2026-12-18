/**
 * Status checks, answered the way every Atelier site answers them.
 *
 *   /livez    the Worker is running. The Atelier hub reads it every minute.
 *   /readyz   it can take traffic now.
 *
 * GET is 200 `ok`, HEAD is 200 with no body, anything else is 405. Both
 * paths are answered by src/server.ts before anything else sees the request:
 * no HTTPS or www redirect, no TanStack routing, no session, no rate limit. They touch
 * nothing either, no D1 and no outside call. If this code runs, the Worker
 * is up; a D1 outage shows as errors from the requests that do reach it.
 *
 * /readyz answers like /livez. The standard has it return 503 from SIGTERM
 * until exit so a rolling update can drain an instance, but a Worker gets
 * no SIGTERM and has nothing to drain: Cloudflare moves traffic between
 * versions itself.
 */

const HEALTH_PATHS: ReadonlySet<string> = new Set(['/livez', '/readyz'])

const HEALTH_HEADERS = {
  'content-type': 'text/plain; charset=utf-8',
  'cache-control': 'no-store',
} as const

/** The answer to a status check, or null when the request is not one. */
export function healthResponse(request: Request): Response | null {
  const { pathname } = new URL(request.url)
  if (!HEALTH_PATHS.has(pathname)) return null

  if (request.method === 'GET') {
    return new Response('ok', { status: 200, headers: HEALTH_HEADERS })
  }
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers: HEALTH_HEADERS })
  }
  return new Response(null, {
    status: 405,
    headers: { ...HEALTH_HEADERS, allow: 'GET, HEAD' },
  })
}
