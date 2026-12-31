import type { CheckItem } from '@shared/settings'

/** The face of a gauge: where it starts and ends, and the numbers printed on it. */
export interface Dial {
  lo: number
  hi: number
  ticks: number[]
  /** The part that is all right. */
  from: number
  to: number
}

type Range = Pick<CheckItem, 'min' | 'max' | 'unit'>

const clean = (n: number) => Math.round(n * 1000) / 1000
/** 1, 2, 2.5 and 5, and their tens: the steps real gauges are printed with. */
function step(raw: number): number {
  const mag = 10 ** Math.floor(Math.log10(raw))
  return clean([1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-9)!)
}

/**
 * A gauge with room on both sides of what is allowed, so that a needle outside it is seen to be outside. Nothing below zero unless
 * the range itself goes there, and a percentage stops at a hundred. Without a range there is nothing to show.
 */
export function dialFor({ min, max, unit }: Range): Dial | null {
  if (min === undefined && max === undefined) return null
  const span = min !== undefined && max !== undefined ? max - min : Math.abs(max ?? min!) || 1
  let lo = min === undefined ? Math.min(0, max!) : min - span * (max === undefined ? 1 : 0.6)
  let hi = max === undefined ? min! + span : max + span * 0.6
  if ((min ?? 0) >= 0) lo = Math.max(0, lo)
  if (unit === '%') [lo, hi] = [0, 100]
  const by = step((hi - lo || 1) / 6)
  lo = clean(Math.floor(lo / by + 1e-9) * by)
  hi = clean(Math.ceil(hi / by - 1e-9) * by)
  const ticks: number[] = []
  for (let v = lo; v <= hi + by / 1000; v += by) ticks.push(clean(v))
  return { lo, hi, ticks, from: min ?? lo, to: max ?? hi }
}

/** Where a value stands on the face, from 0 to 1. A needle that is off the scale rests just past its end. */
export const along = (d: Dial, value: number): number => Math.min(1.035, Math.max(-0.035, (value - d.lo) / (d.hi - d.lo || 1)))

export type Side = 'low' | 'fine' | 'high'
export const sideOf = ({ min, max }: Range, value: number): Side => (min !== undefined && value < min ? 'low' : max !== undefined && value > max ? 'high' : 'fine')

/** What has been typed so far, or null while it is not a number yet. */
export function typed(text: string): number | null {
  if (!/\d/.test(text)) return null
  const n = Number(text.replace(/\.$/, ''))
  return Number.isFinite(n) ? n : null
}
