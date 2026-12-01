import { eq, inArray } from 'drizzle-orm'
import { db } from '~/db'
import { pushSubscriptions } from '~/db/schema'
import { assert } from '~/lib/assert'
import { env } from '../env'
import { sendWebPush } from './webpush'
import type { PushTarget, VapidKeys } from './webpush'

/**
 * Notifications to the shop's admins — in practice the barber's iPad, with
 * the admin saved to its Home Screen. Each device that turned notifications
 * on is a row in push_subscriptions; a notification goes to all of them.
 */

/** What the service worker (public/admin-sw.js) shows. */
export interface AdminNotification {
  title: string
  body: string
  /** Opened when the notification is tapped. Admin paths only. */
  url: string
  /** Same tag replaces an earlier notification instead of stacking. */
  tag?: string
}

/** Devices per send: a shop has a handful; a cap keeps one send bounded. */
const DEVICES_MAX = 20

function vapidKeys(): VapidKeys | null {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return null
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.APP_URL }
}

/** The key a browser subscribes with, or null when notifications aren't set up on this server. */
export function vapidPublicKey(): string | null {
  return vapidKeys()?.publicKey ?? null
}

/**
 * Sends to every subscribed device. Never throws — a notification is a
 * courtesy on top of the booking, which has already happened. Devices the
 * push service reports gone are forgotten. Without VAPID keys (a local dev
 * server) the notification is printed instead.
 */
export async function notifyAdmins(notification: AdminNotification): Promise<{ sent: number; failed: number }> {
  assert(notification.url.startsWith('/admin'), 'a notification opens an admin page')
  const keys = vapidKeys()
  if (!keys) {
    console.log(`[dev] notification: ${notification.title} | ${notification.body} | ${notification.url}`)
    return { sent: 0, failed: 0 }
  }
  try {
    const devices = await db.select().from(pushSubscriptions).limit(DEVICES_MAX)
    return await deliver(devices, notification, keys)
  } catch (error) {
    console.error('notifyAdmins failed', error)
    return { sent: 0, failed: 1 }
  }
}

/** One device only — the admin's "send a test" button. */
export async function notifyDevice(endpoint: string, notification: AdminNotification) {
  const keys = vapidKeys()
  if (!keys) return { sent: 0, failed: 0 }
  const devices = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).limit(1)
  return deliver(devices, notification, keys)
}

async function deliver(devices: (PushTarget & { id: string })[], notification: AdminNotification, keys: VapidKeys) {
  assert(devices.length <= DEVICES_MAX, 'sends are bounded')
  const results = await Promise.all(
    devices.map((device) => sendWebPush(device, notification, keys).catch((error: unknown) => {
      console.error(`web push to ${new URL(device.endpoint).host} threw`, error)
      return 'failed' as const
    })),
  )
  const gone = devices.filter((_, i) => results[i] === 'gone').map((d) => d.id)
  if (gone.length > 0) await db.delete(pushSubscriptions).where(inArray(pushSubscriptions.id, gone))
  return { sent: results.filter((r) => r === 'sent').length, failed: results.filter((r) => r === 'failed').length }
}

/** Saves (or re-points to this admin) one device's subscription. */
export async function saveSubscription(userId: string, target: PushTarget, userAgent: string | null) {
  const values = { userId, endpoint: target.endpoint, p256dh: target.p256dh, auth: target.auth, userAgent }
  await db
    .insert(pushSubscriptions)
    .values(values)
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId, p256dh: target.p256dh, auth: target.auth, userAgent } })
}

export async function removeSubscription(endpoint: string) {
  await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint))
}

export async function hasSubscription(endpoint: string): Promise<boolean> {
  const [row] = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint)).limit(1)
  return row !== undefined
}
