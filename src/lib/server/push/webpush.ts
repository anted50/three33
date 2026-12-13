import { assert } from '~/lib/assert'

/**
 * Web Push, written against Web Crypto so it runs on Workers with no
 * dependency: the payload encryption of RFC 8291 (aes128gcm, RFC 8188) and
 * the VAPID authorization of RFC 8292. Pure apart from the fetch in
 * sendWebPush. webpush.test.ts checks encryption against RFC 8291's own
 * worked example, byte for byte.
 */

/** What a browser hands out from pushManager.subscribe(), as stored. */
export interface PushTarget {
  endpoint: string
  /** The browser's P-256 public key, base64url, 65 bytes uncompressed. */
  p256dh: string
  /** The browser's auth secret, base64url, 16 bytes. */
  auth: string
}

/** The server's VAPID key pair, base64url: 65-byte public, 32-byte private. */
export interface VapidKeys {
  publicKey: string
  privateKey: string
  /** A mailto: or https: URL the push service can reach the sender at. */
  subject: string
}

/** RFC 8188 record size; one record carries any payload under ~4 KB. */
const RECORD_SIZE = 4096

/** A push service may hold the message this long if the device is offline. */
const TTL_SECONDS = 60 * 60

/** Push services refuse payloads over 4096 bytes; leave room for the 86-byte header and tag. */
const PAYLOAD_MAX = 3800

const encoder = new TextEncoder()

export function base64urlEncode(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64urlDecode(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const cryptoKey = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, data))
}

/** HKDF with one block of output (all this protocol needs), truncated to `length`. */
async function hkdf(salt: Uint8Array<ArrayBuffer>, ikm: Uint8Array<ArrayBuffer>, info: Uint8Array<ArrayBuffer>, length: number) {
  assert(length <= 32, 'one HMAC-SHA-256 block of output')
  const prk = await hmac(salt, ikm)
  return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, length)
}

/** A P-256 key from its raw parts: `publicRaw` is 65 bytes uncompressed, `privateRaw` 32. */
function jwkOf(publicRaw: Uint8Array, privateRaw?: Uint8Array): JsonWebKey {
  assert(publicRaw.length === 65 && publicRaw[0] === 4, 'an uncompressed P-256 public key')
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: base64urlEncode(publicRaw.slice(1, 33)),
    y: base64urlEncode(publicRaw.slice(33, 65)),
    ext: true,
  }
  if (privateRaw) {
    assert(privateRaw.length === 32, 'a 32-byte P-256 private key')
    jwk.d = base64urlEncode(privateRaw)
  }
  return jwk
}

/** Fixed inputs, for reproducing RFC 8291's example in a test. Normal sends make fresh ones. */
export interface EncryptionSeed {
  /** The sender's one-off ECDH key pair, base64url. */
  publicKey: string
  privateKey: string
  /** 16 bytes, base64url. */
  salt: string
}

/** The aes128gcm request body for one push message (RFC 8291 section 3, RFC 8188). */
export async function encryptPayload(target: PushTarget, plaintext: Uint8Array<ArrayBuffer>, seed?: EncryptionSeed) {
  assert(plaintext.length <= PAYLOAD_MAX, 'a push payload fits one record')
  const uaPublic = base64urlDecode(target.p256dh)
  const authSecret = base64urlDecode(target.auth)
  assert(uaPublic.length === 65, 'the browser key is 65 bytes')
  assert(authSecret.length === 16, 'the auth secret is 16 bytes')

  let asPublic: Uint8Array<ArrayBuffer>
  let asPrivate: CryptoKey
  if (seed) {
    asPublic = base64urlDecode(seed.publicKey)
    asPrivate = await crypto.subtle.importKey('jwk', jwkOf(asPublic, base64urlDecode(seed.privateKey)), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits'])
  } else {
    const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
    asPrivate = pair.privateKey
  }
  const salt = seed ? base64urlDecode(seed.salt) : crypto.getRandomValues(new Uint8Array(16))
  assert(salt.length === 16, 'the salt is 16 bytes')

  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const ecdhSecret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPrivate, 256))

  const keyInfo = concat(encoder.encode('WebPush: info\0'), uaPublic, asPublic)
  const ikm = await hkdf(authSecret, ecdhSecret, keyInfo, 32)
  const cek = await hkdf(salt, ikm, encoder.encode('Content-Encoding: aes128gcm\0'), 16)
  const nonce = await hkdf(salt, ikm, encoder.encode('Content-Encoding: nonce\0'), 12)

  // One record, so it is the last: the 0x02 delimiter, no further padding.
  const padded = concat(plaintext, new Uint8Array([2]))
  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt'])
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded))

  const header = new Uint8Array(16 + 4 + 1 + asPublic.length)
  header.set(salt, 0)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = asPublic.length
  header.set(asPublic, 21)
  return concat(header, ciphertext)
}

/** The VAPID JWT for one push service origin (RFC 8292), ES256-signed. */
export async function vapidToken(endpoint: string, keys: VapidKeys, now = Date.now()): Promise<string> {
  const audience = new URL(endpoint).origin
  const header = base64urlEncode(encoder.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  // Push services refuse an expiry more than 24 hours out; 12 is the usual choice.
  const claims = { aud: audience, exp: Math.floor(now / 1000) + 12 * 60 * 60, sub: keys.subject }
  const body = base64urlEncode(encoder.encode(JSON.stringify(claims)))
  const signingKey = await crypto.subtle.importKey(
    'jwk',
    jwkOf(base64urlDecode(keys.publicKey), base64urlDecode(keys.privateKey)),
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  )
  // Web Crypto's ECDSA signature is already JOSE's raw r || s.
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signingKey, encoder.encode(`${header}.${body}`))
  return `${header}.${body}.${base64urlEncode(new Uint8Array(signature))}`
}

/** What became of one push: delivered, or the subscription is dead and should be forgotten. */
export type PushResult = 'sent' | 'gone' | 'failed'

/** Encrypts `payload` (JSON) for one browser and posts it to its push service. */
export async function sendWebPush(target: PushTarget, payload: unknown, keys: VapidKeys): Promise<PushResult> {
  const body = await encryptPayload(target, encoder.encode(JSON.stringify(payload)))
  const response = await fetch(target.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${await vapidToken(target.endpoint, keys)}, k=${keys.publicKey}`,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(TTL_SECONDS),
      Urgency: 'high',
    },
    body,
  })
  if (response.ok) return 'sent'
  // 404/410: the browser unsubscribed or the subscription expired.
  if (response.status === 404 || response.status === 410) return 'gone'
  console.error(`web push: ${new URL(target.endpoint).host} answered ${response.status}: ${await response.text().catch(() => '')}`)
  return 'failed'
}

/** A fresh VAPID key pair, base64url — for scripts/vapid-keys.ts. */
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])) as CryptoKeyPair
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey)
  assert(typeof jwk.d === 'string', 'an exported private key has d')
  return { publicKey: base64urlEncode(publicKey), privateKey: jwk.d }
}
