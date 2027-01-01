import { eq } from 'drizzle-orm'
import superjson, { type SuperJSONResult } from 'superjson'
import { sha256 } from '@shared/ids'
import { schema } from '../db/client'
import type { Ctx, User } from './context'
import { Refusal } from './refuse'

const { taps } = schema

/** So long a request waits for an earlier one with the same tap that is still at work. */
const WAIT = 10_000
const LOOK = 250
/**
 * A call for help belongs to the person, whatever role the app is on by now. Done twice it is still one alert, because the second time the
 * open one is found again. So it waits for an earlier try only for a moment: if the server was stopped halfway, nobody can be told to go and look.
 */
const HELP = 'care.raiseSos'
const WAIT_FOR_HELP = 1500
const IV = 12

/** Only the phone that made the tap knows its number, so only that phone can read the answer again. Some answers hold a joining link. */
const lockFor = async (tap: string): Promise<CryptoKey> => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`answer to ${tap}`)), 'AES-GCM', false, ['encrypt', 'decrypt'])
async function lock(tap: string, answer: unknown): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(IV))
  const text = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await lockFor(tap), new TextEncoder().encode(JSON.stringify(superjson.serialize(answer)))))
  const out = new Uint8Array(IV + text.length)
  out.set(iv)
  out.set(text, IV)
  return out
}
async function unlock(tap: string, kept: Uint8Array): Promise<unknown> {
  const all = new Uint8Array(kept)
  const text = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, IV) }, await lockFor(tap), all.subarray(IV))
  return superjson.deserialize(JSON.parse(new TextDecoder().decode(text)) as SuperJSONResult)
}

/**
 * One tap, one change. A phone that gets no answer cannot know whether the server has done what it was asked, so somebody taps again:
 * and a payment would be taken twice, a flat rung twice, a notice sent to everybody twice. The second time the same number comes with
 * the request (`web/lib/tap.ts`), and then the first answer is given again. A change that was refused leaves nothing behind.
 */
export async function once<R extends { ok: boolean }>(ctx: Ctx & { user: User; tap: string }, path: string, next: () => Promise<R>): Promise<R> {
  const { db, tap } = ctx
  const help = path === HELP
  // In the same role and place as before. Somebody who has lost the role since then is refused like everybody else.
  const key = await sha256([tap, ctx.user.id, ...(help ? [] : [ctx.member?.id, ctx.society?.id]), path].join(' '))
  const mine = eq(taps.key, key)
  const run = async () => {
    const result = await next()
    if (result.ok) await db.update(taps).set({ answer: await lock(tap, (result as { data?: unknown }).data) }).where(mine)
    else await db.delete(taps).where(mine)
    return result
  }
  for (let waited = 0; ; waited += LOOK) {
    const [first] = await db.insert(taps).values({ key, at: ctx.platform.now() }).onConflictDoNothing().returning({ key: taps.key })
    if (first) return run()
    const [known] = await db.select({ answer: taps.answer }).from(taps).where(mine)
    if (known?.answer) return { ok: true, data: await unlock(tap, known.answer), ctx } as unknown as R
    if (known && help && waited >= WAIT_FOR_HELP) return run()
    // The server was stopped halfway, or is very slow. Nobody can say which, and to try blindly is what this is here to prevent.
    if (waited >= WAIT) throw new Refusal('PRECONDITION_FAILED', 'We cannot tell yet whether this went through the first time. Look whether it is there before you send it again.', 'अभी पता नहीं चल पा रहा कि यह पहली बार में हो गया था या नहीं। दोबारा भेजने से पहले देख लें।')
    // Nothing there any more: the first one was refused, and this one is next in line.
    if (known) await new Promise((r) => setTimeout(r, LOOK))
  }
}
