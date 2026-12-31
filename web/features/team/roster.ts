import type { RosterShift, Shift } from '@shared/duty'
import { addDays } from '@shared/time'
import type { Out } from '@/lib/api'

export type Week = Out['team']['roster']
export type Member = Week['people'][number]
export type Cell = Member['cells'][number]

/** What the next tap paints. `post` is null when everybody keeps the post they have. */
export interface Brush {
  shift: RosterShift
  post: string | null
}
/** One day of one person, painted and not saved yet. */
export interface Stroke {
  userId: string
  day: string
  shift: RosterShift
  post: string
  usualPost: string
  was: { shift: RosterShift; post: string; rostered: boolean }
}
/** Everything painted since the last save, over as many weeks as were opened. */
export type Draft = ReadonlyMap<string, Stroke>
export const noStrokes: Draft = new Map()

export const keyOf = (userId: string, day: string): string => `${userId} ${day}`
export const locked = (c: Cell, today: string): boolean => c.day < today || c.onLeave

/** The draft with one more cell painted. Painting a cell back to what it was takes it out of the draft again. */
export function paint(draft: Draft, m: Member, c: Cell, to: { shift: RosterShift; post: string | null }): Draft {
  const key = keyOf(m.userId, c.day)
  const post = to.post ?? draft.get(key)?.post ?? c.post
  const next = new Map(draft)
  if (c.rostered && c.shift === to.shift && c.post === post) next.delete(key)
  else next.set(key, { userId: m.userId, day: c.day, shift: to.shift, post, usualPost: m.post, was: { shift: c.shift, post: c.post, rostered: c.rostered } })
  return next
}
export function unpaint(draft: Draft, m: Member, c: Cell): Draft {
  const next = new Map(draft)
  next.delete(keyOf(m.userId, c.day))
  return next
}
export const sameDraft = (a: Draft, b: Draft): boolean => a.size === b.size && [...a].every(([k, s]) => b.get(k)?.shift === s.shift && b.get(k)?.post === s.post)

/** A cell as it stands, with what has been painted over it. */
export function cellNow(draft: Draft, m: Member, c: Cell): Cell & { painted: boolean } {
  const s = draft.get(keyOf(m.userId, c.day))
  return s ? { ...c, shift: s.shift, post: s.post, rostered: true, painted: true } : { ...c, painted: false }
}

/** Who will get a message when this is saved. The server tells a person once, and only if a shift or a post of theirs really changed. */
export function whoIsTold(draft: Draft, me: string): Set<string> {
  return new Set([...draft.values()].filter((s) => s.userId !== me && (s.shift !== s.was.shift || s.post !== s.was.post)).map((s) => s.userId))
}

/**
 * The week before as it stands now, painted over this one. Days that somebody has already planned or painted stay as they are, and so do days
 * that have passed. Nothing is saved, so it can be looked at and undone like any other stroke.
 */
export function copyWeek(draft: Draft, from: Week, to: Week, today: string): { draft: Draft; copied: number; kept: number } {
  let next = draft
  let copied = 0
  let kept = 0
  for (const m of to.people) {
    const before = from.people.find((p) => p.userId === m.userId)
    if (!before) continue
    m.cells.forEach((c, i) => {
      const source = cellNow(draft, before, before.cells[i]!)
      if (!source.rostered || locked(c, today)) return
      if (c.rostered || next.has(keyOf(m.userId, c.day))) return void kept++
      next = paint(next, m, c, { shift: source.shift, post: source.post })
      copied++
    })
  }
  return { draft: next, copied, kept }
}

/** Saved in batches the server accepts, with nobody split over two: each batch sends its own messages. */
export function batches(draft: Draft, max = 1000): { userId: string; day: string; shift: RosterShift; post: string }[][] {
  const out: { userId: string; day: string; shift: RosterShift; post: string }[][] = [[]]
  for (const userId of new Set([...draft.values()].map((s) => s.userId))) {
    const theirs = [...draft.values()].filter((s) => s.userId === userId).map((s) => ({ userId, day: s.day, shift: s.shift, post: s.post === s.usualPost ? '' : s.post }))
    if (out[out.length - 1]!.length + theirs.length > max) out.push([])
    out[out.length - 1]!.push(...theirs)
  }
  return out.filter((b) => b.length)
}

// ── What a supervisor would want to be warned about ──────────────────

export interface Warning {
  kind: 'rest' | 'gate' | 'night' | 'off'
  /** The day to look at. For `rest` it is the morning after, for `off` the first day that can still be given. */
  day: string
  /** Whom it is about. For `off` the first of `people`. */
  userId?: string
  name?: string
  people?: number
  shift?: RosterShift
}
const ROUND = ['A', 'B', 'C'] as const satisfies readonly Shift[]

/** Guards standing at the main gate for each round-the-clock shift of a day, and all guards at work that night. */
export function gateCover(people: Member[], draft: Draft, index: number, gate: string | undefined): { at: Record<'A' | 'B' | 'C', number>; night: number; guards: number } {
  const guards = people.filter((p) => p.role === 'guard')
  const now = guards.map((m) => cellNow(draft, m, m.cells[index]!)).filter((c) => !c.onLeave)
  // Where nobody has a gate for a post, every guard counts as being at the gate.
  const posted = gate !== undefined && guards.some((m) => m.post === gate || m.cells.some((c) => c.post === gate))
  const at = Object.fromEntries(ROUND.map((s) => [s, now.filter((c) => c.shift === s && (!posted || c.post === gate)).length])) as Record<'A' | 'B' | 'C', number>
  return { at, night: now.filter((c) => c.shift === 'C').length, guards: guards.length }
}

export function warningsFor(week: Week, draft: Draft, today: string, gate: string | undefined, around: { before?: Week; after?: Week } = {}): Warning[] {
  const out: Warning[] = []
  week.days.forEach(({ day }, i) => {
    if (day < today) return
    const { at, night, guards } = gateCover(week.people, draft, i, gate)
    if (!guards) return
    if (!night) out.push({ kind: 'night', day })
    for (const s of ROUND) if (!at[s] && !(s === 'C' && !night)) out.push({ kind: 'gate', day, shift: s })
  })
  for (const m of week.people) {
    const line = [around.before?.people.find((p) => p.userId === m.userId)?.cells[6], ...m.cells, around.after?.people.find((p) => p.userId === m.userId)?.cells[0]].map((c) => c && cellNow(draft, m, c))
    for (let i = 1; i < line.length; i++) {
      const [night, next] = [line[i - 1], line[i]]
      if (!night || !next || next.day < today || night.onLeave || next.onLeave || addDays(night.day, 1) !== next.day) continue
      if (night.shift === 'C' && (next.shift === 'A' || next.shift === 'G')) out.push({ kind: 'rest', day: next.day, userId: m.userId, name: m.name, shift: next.shift })
    }
  }
  // One line for all of them: a week nobody has planned yet would otherwise be nothing but this.
  const without = week.people.filter((m) => m.cells.every((c) => !c.onLeave && cellNow(draft, m, c).shift !== 'OFF'))
  const open = week.days.find(({ day }) => day >= today)
  if (without[0] && open) out.push({ kind: 'off', day: open.day, userId: without[0].userId, name: without[0].name, people: without.length })
  return out
}
