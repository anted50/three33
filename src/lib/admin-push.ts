import { assert } from '~/lib/assert'
import { adminBookingApi } from '~/lib/booking/admin-api'

/**
 * Browser side of the admin's notifications (server: lib/server/push). One
 * device at a time: this browser's service worker, permission and push
 * subscription. iPad and iPhone only allow it in the admin saved to the
 * Home Screen and opened from there, never in a Safari tab.
 */

const SW_URL = '/admin-sw.js'
const SW_SCOPE = '/admin'

export type PushState =
  /** This browser can't do Web Push at all. */
  | 'unsupported'
  /** iPad/iPhone in a Safari tab: it must be added to the Home Screen first. */
  | 'needs-install'
  /** The server has no VAPID keys. */
  | 'not-configured'
  /** The person said no; only the device's Settings can undo that. */
  | 'blocked'
  | 'off'
  | 'on'

function isAppleMobile(): boolean {
  // iPadOS reports itself as a Mac; touch tells them apart.
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

function isInstalled(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

function supported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(SW_SCOPE)
  return registration ? registration.pushManager.getSubscription() : null
}

export async function pushState(): Promise<PushState> {
  if (isAppleMobile() && !isInstalled()) return 'needs-install'
  if (!supported()) return 'unsupported'
  const subscription = await currentSubscription()
  const server = await adminBookingApi.push(subscription?.endpoint)
  if (!server.publicKey) return 'not-configured'
  if (Notification.permission === 'denied') return 'blocked'
  return subscription && server.subscribed ? 'on' : 'off'
}

/** Must run from a tap: Safari only asks for permission inside a user gesture. */
export async function turnOn(): Promise<PushState> {
  assert(supported(), 'turnOn is offered only where push works')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'

  const { publicKey } = await adminBookingApi.push()
  if (!publicKey) return 'not-configured'
  const registration = await navigator.serviceWorker.register(SW_URL, { scope: SW_SCOPE })
  await navigator.serviceWorker.ready
  // A subscription made with an older key is refused by the push service; start fresh.
  const old = await registration.pushManager.getSubscription()
  if (old) await old.unsubscribe()
  const subscription = await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64urlToBytes(publicKey),
  })
  const json = subscription.toJSON()
  assert(json.endpoint && json.keys?.p256dh && json.keys.auth, 'a push subscription has an endpoint and keys')
  await adminBookingApi.savePush({ endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth } })
  return 'on'
}

export async function turnOff(): Promise<PushState> {
  const subscription = await currentSubscription()
  if (subscription) {
    await adminBookingApi.removePush(subscription.endpoint)
    await subscription.unsubscribe()
  }
  return 'off'
}

/** Sends this device a test notification; resolves to whether one was delivered. */
export async function sendTest(): Promise<boolean> {
  const subscription = await currentSubscription()
  if (!subscription) return false
  const { sent } = await adminBookingApi.testPush(subscription.endpoint)
  return sent > 0
}

function base64urlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}
