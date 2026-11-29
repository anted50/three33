/*
 * The admin's service worker: shows the notifications the server pushes
 * (lib/server/push/notify.ts) and opens the right admin page when one is
 * tapped. Registered with scope /admin by the admin's notification card
 * (lib/admin-push.ts). It caches nothing: admin always loads from the network.
 */

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('push', (event) => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    // A payload that isn't JSON still gets a notification, so nothing is silently lost.
    data = { title: 'Three33', body: event.data ? event.data.text() : '' }
  }
  const url = typeof data.url === 'string' && data.url.startsWith('/admin') ? data.url : '/admin'
  event.waitUntil(
    self.registration.showNotification(data.title || 'Three33', {
      body: data.body || '',
      tag: data.tag,
      icon: '/web-app-manifest-192x192.png',
      badge: '/favicon-96x96.png',
      data: { url },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = (event.notification.data && event.notification.data.url) || '/admin'
  event.waitUntil(
    (async () => {
      // Reuse an open admin window if there is one; otherwise open the app.
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of windows) {
        if (new URL(client.url).pathname.startsWith('/admin') && 'focus' in client) {
          await client.focus()
          if ('navigate' in client) await client.navigate(url)
          return
        }
      }
      await self.clients.openWindow(url)
    })(),
  )
})
