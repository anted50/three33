import { describe, expect, it, vi } from 'vitest'
import { db } from '~/db'
import { pushSubscriptions, users } from '~/db/schema'

/**
 * Sending to the admin's devices on a real local D1, with the push service
 * faked: every device is tried, and one the service reports gone is
 * forgotten.
 */

vi.mock('../env', async (importOriginal) => {
  const real = await importOriginal<typeof import('../env')>()
  return { env: { ...real.env, VAPID_PUBLIC_KEY: 'B'.repeat(87), VAPID_PRIVATE_KEY: 'a'.repeat(43) } }
})
const sendWebPush = vi.fn()
vi.mock('./webpush', () => ({ sendWebPush }))

const { notifyAdmins, saveSubscription, hasSubscription, vapidPublicKey } = await import('./notify')

describe('admin notifications', () => {
  it('sends to every device and forgets the ones the push service says are gone', async () => {
    const userId = crypto.randomUUID()
    await db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: 'Barber', role: 'admin' })
    const keys = { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }
    await saveSubscription(userId, { endpoint: 'https://web.push.apple.com/ipad', ...keys }, 'iPad')
    await saveSubscription(userId, { endpoint: 'https://fcm.googleapis.com/old-phone', ...keys }, null)
    sendWebPush.mockImplementation(async (target: { endpoint: string }) => (target.endpoint.includes('old-phone') ? 'gone' : 'sent'))

    expect(vapidPublicKey()).toBe('B'.repeat(87))
    const result = await notifyAdmins({ title: 'Шинэ захиалга', body: 'x', url: '/admin/bookings' })
    expect(result).toEqual({ sent: 1, failed: 0 })
    expect(sendWebPush).toHaveBeenCalledTimes(2)
    expect(await hasSubscription('https://web.push.apple.com/ipad')).toBe(true)
    expect(await hasSubscription('https://fcm.googleapis.com/old-phone')).toBe(false)

    await db.delete(pushSubscriptions)
  })

  it('never throws: a failed send is counted, not raised', async () => {
    const userId = crypto.randomUUID()
    await db.insert(users).values({ id: userId, email: `${userId}@example.com`, name: 'Barber', role: 'admin' })
    await saveSubscription(userId, { endpoint: 'https://web.push.apple.com/ipad2', p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, null)
    sendWebPush.mockRejectedValue(new Error('network down'))
    await expect(notifyAdmins({ title: 't', body: 'b', url: '/admin' })).resolves.toEqual({ sent: 0, failed: 1 })
    await db.delete(pushSubscriptions)
  })
})
