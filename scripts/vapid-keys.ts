/**
 * Makes a VAPID key pair for admin notifications (lib/server/push).
 *
 *   npm run vapid-keys
 *
 * One pair per environment, made once. Put VAPID_PUBLIC_KEY in the
 * environment's vars (or .env locally) and VAPID_PRIVATE_KEY as a secret:
 *   npx wrangler secret put VAPID_PRIVATE_KEY [--env staging]
 * Changing the pair later turns notifications off on every device until it
 * is switched on again from admin.
 */
import { generateVapidKeys } from '../src/lib/server/push/webpush'

const { publicKey, privateKey } = await generateVapidKeys()
console.log(`VAPID_PUBLIC_KEY=${publicKey}`)
console.log(`VAPID_PRIVATE_KEY=${privateKey}`)
