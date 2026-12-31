import { isIP } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { eq } from 'drizzle-orm'
import webpush from 'web-push'
import type { Platform } from '../core/platform'
import { schema, type Db } from '../db/client'

const GIVE_UP_MS = 10_000
const RETRY_MS = 1_000
/** Push services take 4 KB after encryption. */
const MAX_BYTES = 3_000

export interface VapidKeys {
  publicKey: string
  privateKey: string
}

/** The keys that prove an alert comes from this server. Made once and kept, because every phone that turned alerts on is tied to them. */
export async function keptVapidKeys(db: Db): Promise<VapidKeys> {
  await db.insert(schema.appState).values({ key: 'vapid', value: webpush.generateVAPIDKeys() }).onConflictDoNothing()
  const [row] = await db.select({ value: schema.appState.value }).from(schema.appState).where(eq(schema.appState.key, 'vapid'))
  return row!.value as VapidKeys
}

/** The address comes from a phone, so it could point anywhere. Only the open internet has push services. */
function isPublic(endpoint: string): boolean {
  const { protocol, hostname } = new URL(endpoint)
  return protocol === 'https:' && hostname.includes('.') && !isIP(hostname) && !/\.(local|localhost|internal|lan|home)$/i.test(hostname)
}

export function createPush(keys: VapidKeys, subject: string, send: typeof webpush.sendNotification = webpush.sendNotification): NonNullable<Platform['sendPush']> {
  return async (target, payload, { urgent, ttlSeconds }) => {
    if (!isPublic(target.endpoint)) return 'gone'
    const whole = JSON.stringify(payload)
    // The words matter more than the extras.
    const body = Buffer.byteLength(whole) > MAX_BYTES ? JSON.stringify({ ...payload, data: undefined }) : whole
    const options = { vapidDetails: { subject, ...keys }, TTL: ttlSeconds, urgency: urgent ? ('high' as const) : ('normal' as const), timeout: GIVE_UP_MS }
    for (let attempt = 1; ; attempt++) {
      try {
        await send({ endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } }, body, options)
        return 'sent'
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode
        if (status === 404 || status === 410) return 'gone'
        // A gate ring or an SOS is worth a second try when the push service only stumbled.
        const stumbled = !status || status === 429 || status >= 500
        if (urgent && stumbled && attempt === 1) {
          await sleep(RETRY_MS)
          continue
        }
        console.error(`push to ${new URL(target.endpoint).host} failed: ${status ?? (error as Error).message}`)
        return 'failed'
      }
    }
  }
}
