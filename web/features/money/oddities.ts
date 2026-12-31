import { rupees } from '@shared/money'
import type { Out } from '@/lib/api'

export type Preview = Out['billing']['preview']
export type Draft = Preview['flats'][number]

/** What every bill has. Anything else on it is an extra charge. */
export const BASE_LINES: readonly string[] = ['fixed', 'service', 'capital', 'power', 'water']

export interface Odd {
  /** Higher is stranger. Zero is an ordinary bill. */
  score: number
  words: string
}

/**
 * What a careful accountant would stop at: a flat with no area, a first bill, a sum far from last month's. Each says why in words,
 * so nobody has to open a bill to find out there was a hall booking.
 */
export function oddity(f: Draft, before: string, hadBefore: boolean): Odd {
  const extra = f.lines.filter((l) => !BASE_LINES.includes(l.key))
  const named = extra.length === 1 ? extra[0]!.label : extra.length > 1 ? `${extra[0]!.label} and ${extra.length - 1} more` : ''
  if (!f.areaSqft) return { score: 1e9, words: 'No area on record, so no upkeep is billed' }
  if (f.lastPaise === null) return hadBefore ? { score: 1e8, words: `No bill in ${before}` } : { score: 0, words: named }
  const change = f.changePaise ?? 0
  if (Math.abs(change) >= 300_00 && Math.abs(change) >= f.lastPaise * 0.12)
    return { score: Math.abs(change), words: `${rupees(Math.abs(change))} ${change > 0 ? 'more' : 'less'} than ${before}${named && change > 0 ? `: ${named}` : ''}` }
  return { score: 0, words: named }
}
