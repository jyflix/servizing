import { count } from '@shared/money'
import { READING_KINDS, type ReadingKind } from '@shared/upkeep'
import type { Band } from './BandChart'
import type { Reading } from './words'

/** A figure off a meter: with commas, and with the half hour it may have. */
export function figure(n: number): string {
  const [whole = '0', part] = n.toFixed(2).replace(/\.?0+$/, '').split('.')
  return `${count(Number(whole))}${part ? `.${part}` : ''}`
}
/** Counted in whole events, so columns say more than a line between them. */
export const AS_BARS = new Set<ReadingKind>(['dg_hours', 'diesel_l', 'tankers'])
/** With fewer days than this nobody can say what is usual. */
const ENOUGH = 8

const at = (sorted: number[], p: number): number => {
  const i = (sorted.length - 1) * p
  const lo = Math.floor(i)
  return sorted[lo]! + (sorted[Math.min(lo + 1, sorted.length - 1)]! - sorted[lo]!) * (i - lo)
}
const round = (n: number, by: number) => Math.round(n / by) * by

/**
 * What is normal here, read off the last weeks: the range that eight days out of ten fall into, and a third as much again on both
 * sides, so that only a day that really stands out does. No figure from a book would fit both a tower of twelve floors and a row of
 * villas. Only what comes out of a tap, and how full the tanks have to be, is the same for both.
 */
export function usualOf(r: Pick<Reading, 'kind' | 'points'>): Band | null {
  const { normal } = READING_KINDS[r.kind]
  if (normal) return normal
  const values = r.points.map((p) => p.value).sort((a, b) => a - b)
  if (values.length < ENOUGH) return null
  const [low, high] = [at(values, 0.1), at(values, 0.9)]
  if (AS_BARS.has(r.kind)) return { from: 0, to: Math.ceil(high * 1.35) }
  const room = Math.max((high - low) * 0.35, high * 0.02)
  const step = high >= 1000 ? 50 : high >= 100 ? 5 : 1
  return { from: Math.max(0, round(low - room, step)), to: round(high + room, step) }
}
export type Side = 'low' | 'usual' | 'high'
/** More sun is never a worry. */
const GOOD_WHEN_HIGH = new Set<ReadingKind>(['solar_kwh'])
export const worthAsking = (kind: ReadingKind, v: number, b: Band | null): Side => {
  const side = sideIn(v, b)
  return side === 'high' && GOOD_WHEN_HIGH.has(kind) ? 'usual' : side
}
export const sideIn = (v: number, b: Band | null): Side => (b?.to !== undefined && v > b.to ? 'high' : b?.from !== undefined && v < b.from ? 'low' : 'usual')

/**
 * One digit too many, or a point that was forgotten, is the usual slip: twice the most that is ever seen, or half the least, has to be
 * meant. Where little is counted in whole numbers, a few more are no slip.
 */
export function isWild(kind: ReadingKind, v: number, b: Band | null): boolean {
  if (b?.to === undefined || b.from === undefined) return false
  const few = READING_KINDS[kind].normal ? 0 : 5
  return (b.to > 0 && v > Math.max(b.to * 2, b.to + few)) || (b.from > 0 && v < b.from / 2)
}

/** One value for every day, with a gap where nobody wrote anything. */
export const byDay = (r: Pick<Reading, 'points'>, days: readonly string[]): (number | null)[] => {
  const known = new Map(r.points.map((p) => [p.day, p.value]))
  return days.map((d) => known.get(d) ?? null)
}

/**
 * Diesel for every hour the generator ran, over the weeks and on one day. A day on which much more went out of the tank than the
 * hours explain is the one thing in this book that somebody should ask about.
 */
export function perHour(diesel: (number | null)[], hours: (number | null)[]): { usual: number | null; on: (number | null)[]; odd: number[] } {
  const on = diesel.map((d, i) => (d !== null && hours[i] ? d / hours[i] : null))
  const sum = (list: (number | null)[]) => list.reduce<number>((n, v, i) => n + (v !== null && diesel[i] !== null && hours[i] ? v : 0), 0)
  const ran = sum(hours)
  if (ran < 5) return { usual: null, on, odd: [] }
  // The middle one, so that a single bad day does not move what it is measured against.
  const usual = at(on.filter((v): v is number => v !== null).sort((a, b) => a - b), 0.5)
  const odd = diesel.flatMap((d, i) => (d && ((on[i] !== null && on[i]! > usual * 1.35) || hours[i] === 0) ? [i] : []))
  return { usual: Math.round(usual * 10) / 10, on, odd }
}
