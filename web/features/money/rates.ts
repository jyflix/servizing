import { buildBill, type BillingRules } from '@shared/billing'
import type { Paise } from '@shared/money'
import { addMonths, istMonth } from '@shared/time'
import type { Out } from '@/lib/api'

export type RatesData = Out['billing']['rates']

/** The last rate agreed. Several changes may lie ahead, and this is where they end. */
export const newestRate = (r: RatesData): Paise => r.history[0]?.afterPaisePerSqft ?? r.perSqftPaise

/** The rate in force on a day. The history holds what it was before each change; the newest one agreed may only start later. */
export function rateAt(r: RatesData, day: string): Paise {
  const oldest = r.history.toReversed()
  return oldest.find((c) => c.effectiveOn > day)?.beforePaisePerSqft ?? newestRate(r)
}

/** One point a month, so a change shows as a step and the years are evenly spaced. */
export function rateLine(r: RatesData, now = istMonth()): { months: string[]; values: Paise[] } {
  // From just before the first change on record, but never less than a year of it nor more than three.
  const first = addMonths(r.history.at(-1)?.effectiveOn.slice(0, 7) ?? now, -3)
  const [longest, shortest] = [addMonths(now, -35), addMonths(now, -11)]
  const start = first < longest ? longest : first > shortest ? shortest : first
  const end = r.next ? r.history[0]!.effectiveOn.slice(0, 7) : now
  const months: string[] = []
  for (let m = start; m <= end; m = addMonths(m, 1)) months.push(m)
  return { months, values: months.map((m) => rateAt(r, `${m}-01`)) }
}

/** What a flat of this size would pay in a month at a given rate, with everything else as it is now. */
export const monthlyFor = (r: RatesData, areaSqft: number, perSqftPaise: Paise): Paise => buildBill({ ...(r as unknown as BillingRules), fixedPaisePerSqft: perSqftPaise }, areaSqft).totalPaise

/** How far a rate is above the one charged a year before it starts, in percent with one decimal: the server's own sum. */
export function riseOver(r: RatesData, perSqftPaise: Paise, from: string): { yearAgo: Paise; pct: number; needsConsent: boolean } {
  const before = `${addMonths(from.slice(0, 7), -12)}${from.slice(7)}`
  const yearAgo = rateAt(r, before)
  return { yearAgo, pct: yearAgo ? Math.round((perSqftPaise / yearAgo - 1) * 1000) / 10 : 100, needsConsent: perSqftPaise * 100 > yearAgo * (100 + r.capPct) }
}
