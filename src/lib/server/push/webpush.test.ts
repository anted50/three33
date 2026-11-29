import { describe, expect, it } from 'vitest'
import { base64urlDecode, base64urlEncode, encryptPayload, generateVapidKeys, vapidToken } from './webpush'

/**
 * RFC 8291 Appendix A: the worked example, inputs and final message body
 * (section 5) as printed in the RFC.
 */
const RFC8291 = {
  plaintext: 'V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24',
  asPublic: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

describe('web push', () => {
  it('encrypts RFC 8291\'s example to the RFC\'s exact message body', async () => {
    const body = await encryptPayload(
      { endpoint: 'https://push.example.net/push/x', p256dh: RFC8291.uaPublic, auth: RFC8291.authSecret },
      base64urlDecode(RFC8291.plaintext),
      { publicKey: RFC8291.asPublic, privateKey: RFC8291.asPrivate, salt: RFC8291.salt },
    )
    expect(new TextDecoder().decode(base64urlDecode(RFC8291.plaintext))).toBe('When I grow up, I want to be a watermelon')
    expect(base64urlEncode(body)).toBe(RFC8291.body)
  })

  it('makes a fresh salt and key per message', async () => {
    const target = { endpoint: 'https://push.example.net/push/x', p256dh: RFC8291.uaPublic, auth: RFC8291.authSecret }
    const a = await encryptPayload(target, new TextEncoder().encode('hi'))
    const b = await encryptPayload(target, new TextEncoder().encode('hi'))
    expect(base64urlEncode(a)).not.toBe(base64urlEncode(b))
    // salt 16 + rs 4 + idlen 1 + key 65, then 2 bytes + delimiter + 16-byte tag.
    expect(a.length).toBe(86 + 3 + 16)
  })

  it('signs a VAPID token the public key verifies, for the endpoint\'s origin', async () => {
    const keys = { ...(await generateVapidKeys()), subject: 'https://three33barber.com' }
    const token = await vapidToken('https://web.push.apple.com/QGuQ?x=1', keys, Date.UTC(2030, 0, 1))
    const [header, claims, signature] = token.split('.')
    expect(JSON.parse(new TextDecoder().decode(base64urlDecode(claims!)))).toEqual({
      aud: 'https://web.push.apple.com',
      exp: Date.UTC(2030, 0, 1) / 1000 + 12 * 60 * 60,
      sub: 'https://three33barber.com',
    })
    const publicKey = await crypto.subtle.importKey('raw', base64urlDecode(keys.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      publicKey,
      base64urlDecode(signature!),
      new TextEncoder().encode(`${header}.${claims}`),
    )
    expect(valid).toBe(true)
  })
})
