/**
 * Addresses the site no longer has, sent on permanently so old links,
 * bookmarks and search results still land somewhere.
 *
 *   /shop   the storefront's old home page. The link page at / is the only
 *           home now; everything /shop offered is one tap from it.
 *
 * Answered by src/server.ts ahead of TanStack routing, so the router has no
 * route to keep for them. Exact paths (a trailing slash too): anything under
 * them was never a page.
 */

const RETIRED_PATHS: ReadonlyMap<string, string> = new Map([
  ['/shop', '/'],
  ['/shop/', '/'],
])

/** A permanent redirect for a retired address, or null when the path is live. */
export function retiredPathRedirect(request: Request): Response | null {
  const url = new URL(request.url)
  const target = RETIRED_PATHS.get(url.pathname)
  if (target === undefined) return null
  return Response.redirect(new URL(target, url.origin).toString(), 301)
}
