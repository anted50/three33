import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { readBody } from '~/lib/server/api/input'
import { adminOnly } from '~/lib/server/api/middleware'
import { handle } from '~/lib/server/api/respond'
import { hasSubscription, notifyDevice, removeSubscription, saveSubscription, vapidPublicKey } from '~/lib/server/push/notify'

/**
 * The admin's notifications, per device (the barber's iPad, saved to its
 * Home Screen). The browser subscribes with the server's VAPID public key
 * and hands the subscription here.
 *
 * GET    /api/v1/admin/push?endpoint=…   { publicKey, subscribed }
 *        publicKey null = VAPID keys aren't set on this server
 * POST   /api/v1/admin/push              { endpoint, keys: { p256dh, auth } }  saves this device
 * DELETE /api/v1/admin/push              { endpoint }                          forgets it
 * PUT    /api/v1/admin/push              { endpoint }                          sends this device a test
 *
 * Auth   admin (adminOnly)
 */
const endpointInput = z.object({ endpoint: z.url().startsWith('https://').max(1000) })

const subscriptionInput = endpointInput.extend({
  keys: z.object({
    // base64url: a 65-byte P-256 key is 87 characters, a 16-byte secret 22.
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
})

export const Route = createFileRoute('/api/v1/admin/push')({
  server: {
    middleware: [adminOnly],
    handlers: {
      GET: ({ request }) =>
        handle(async () => {
          const endpoint = new URL(request.url).searchParams.get('endpoint')
          return { publicKey: vapidPublicKey(), subscribed: endpoint ? await hasSubscription(endpoint) : false }
        }),
      POST: ({ request, context }) =>
        handle(async () => {
          const { endpoint, keys } = await readBody(request, subscriptionInput)
          await saveSubscription(context.admin.userId, { endpoint, ...keys }, request.headers.get('user-agent'))
          return { subscribed: true }
        }),
      DELETE: ({ request }) =>
        handle(async () => {
          const { endpoint } = await readBody(request, endpointInput)
          await removeSubscription(endpoint)
          return { subscribed: false }
        }),
      PUT: ({ request }) =>
        handle(async () => {
          const { endpoint } = await readBody(request, endpointInput)
          return notifyDevice(endpoint, {
            title: 'Мэдэгдэл ажиллаж байна',
            body: 'Шинэ захиалга болон дараагийн үйлчлүүлэгчийн сануулга энэ төхөөрөмж дээр ирнэ.',
            url: '/admin/bookings',
            tag: 'test',
          })
        }),
    },
  },
})
