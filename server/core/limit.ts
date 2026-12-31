import type { Pair } from '@shared/say'
import { tooMany } from './refuse'

export const TOO_MANY: Pair = ['Too many tries. Please wait a few minutes.', 'बहुत बार कोशिश हो चुकी है। कुछ मिनट बाद फिर करें।']
const buckets = new Map<string, { count: number; resetAt: number }>()

/** A small fixed-window limiter, per instance. Sign-in codes are also counted in the database. */
export function limit(key: string, max: number, windowSeconds: number, en: string = TOO_MANY[0], hi: string = en === TOO_MANY[0] ? TOO_MANY[1] : en): void {
  const now = Date.now()
  const b = buckets.get(key)
  if (!b || b.resetAt < now) {
    if (buckets.size > 20_000) for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k)
    buckets.set(key, { count: 1, resetAt: now + windowSeconds * 1000 })
    return
  }
  b.count++
  if (b.count > max) throw tooMany(en, hi)
}

/** Whether `limit` would refuse the next one, without counting it. For things that only count when they fail. */
export function isFull(key: string, max: number): boolean {
  const b = buckets.get(key)
  return Boolean(b && b.resetAt >= Date.now() && b.count >= max)
}

export const resetLimits = (): void => buckets.clear()
