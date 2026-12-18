/**
 * One address for the site: https://three33barber.com.
 *
 *   http://…   sent to https://. Over plain HTTP the session and cart cookies
 *              (Secure) are dropped by the browser, and anyone on the path
 *              can read or change the page.
 *   www.…      sent to the apex. www is attached to the Worker only to send
 *              people on: one host keeps cookies, QPay callbacks and search
 *              results together.
 *
 * Both in one hop: http://www.three33barber.com/x goes straight to
 * https://three33barber.com/x. Path and query are kept.
 *
 * GET and HEAD get 301. Anything else gets 308, which keeps the method and
 * body: a 301 lets clients turn a POST into a GET and lose what was sent.
 *
 * Local development (localhost, 127.0.0.1, [::1], *.localhost) runs over
 * plain HTTP and is left alone.
 */

const LOCAL_HOSTNAMES: ReadonlySet<string> = new Set(['localhost', '127.0.0.1', '[::1]'])

function isLocal(hostname: string): boolean {
  return LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost')
}

/** A permanent redirect to the canonical origin, or null when already on it. */
export function canonicalOriginRedirect(request: Request): Response | null {
  const url = new URL(request.url)
  if (isLocal(url.hostname)) return null

  const target = new URL(url)
  target.protocol = 'https:'
  if (target.hostname.startsWith('www.')) target.hostname = target.hostname.slice(4)
  if (target.href === url.href) return null

  const keepsMethod = request.method === 'GET' || request.method === 'HEAD'
  return Response.redirect(target.toString(), keepsMethod ? 301 : 308)
}
