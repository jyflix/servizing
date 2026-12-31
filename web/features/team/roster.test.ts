import { describe, expect, it } from 'vitest'
import type { RosterShift, Shift } from '@shared/duty'
import type { Role } from '@shared/roles'
import { addDays } from '@shared/time'
import { batches, cellNow, copyWeek, gateCover, noStrokes, paint, warningsFor, whoIsTold, type Member, type Week } from './roster'

const MONDAY = '2026-12-28'
const member = (userId: string, shift: Shift, more: { role?: Role; post?: string; week?: string; from?: string; planned?: boolean; leave?: number[] } = {}): Member => ({
  id: `m-${userId}`, userId, name: userId, photoId: null, role: more.role ?? 'guard', title: '', shift, post: more.post ?? 'Main gate',
  // One letter for each day: A, B, C, G, or O for a day off.
  cells: [...(more.week ?? shift.repeat(7))].map((s, i) => ({ day: addDays(more.from ?? MONDAY, i), shift: (s === 'O' ? 'OFF' : s) as RosterShift, post: more.post ?? 'Main gate', rostered: more.planned ?? true, onLeave: Boolean(more.leave?.includes(i)) })),
})
const week = (people: Member[], from = MONDAY): Week => ({ from, to: addDays(from, 6), more: false, days: Array.from({ length: 7 }, (_, i) => ({ day: addDays(from, i), past: false, today: false })), people })
const full = () => [member('a', 'A'), member('b', 'B'), member('c', 'C')]
/** What is said about the gate, the nights and the mornings after. Days off have a test of their own. */
const cover = (...of: Parameters<typeof warningsFor>) => warningsFor(...of).filter((w) => w.kind !== 'off')

describe('painting', () => {
  it('forgets a cell that is painted back to what it was', () => {
    const [m] = full()
    const c = m!.cells[2]!
    const once = paint(noStrokes, m!, c, { shift: 'C', post: null })
    expect(cellNow(once, m!, c)).toMatchObject({ shift: 'C', painted: true })
    expect(paint(once, m!, c, { shift: 'A', post: null }).size).toBe(0)
  })
  it('plans a normal shift without telling anybody about it', () => {
    const m = member('a', 'A', { planned: false })
    const draft = paint(noStrokes, m, m.cells[0]!, { shift: 'A', post: null })
    expect(draft.size).toBe(1)
    expect(whoIsTold(draft, 'me').size).toBe(0)
  })
  it('tells each person once, and never the one who saves', () => {
    const [a, b, c] = full() as [Member, Member, Member]
    let draft = paint(noStrokes, a, a.cells[0]!, { shift: 'B', post: null })
    draft = paint(draft, a, a.cells[1]!, { shift: 'B', post: null })
    draft = paint(draft, b, b.cells[1]!, { shift: 'B', post: 'Service gate' })
    draft = paint(draft, c, c.cells[1]!, { shift: 'A', post: null })
    expect([...whoIsTold(draft, 'c')].sort()).toEqual(['a', 'b'])
  })
  it('keeps one person in one batch', () => {
    const people = full()
    let draft = noStrokes
    for (const m of people) for (const c of m.cells) draft = paint(draft, m, c, { shift: 'OFF', post: null })
    expect(batches(draft, 10).map((b) => new Set(b.map((c) => c.userId)).size)).toEqual([1, 1, 1])
    expect(batches(draft)[0]).toHaveLength(21)
    expect(batches(draft)[0]![0]).toMatchObject({ post: '' })
  })
})

describe('copying a week', () => {
  it('leaves planned, painted and past days alone', () => {
    const from = week([member('a', 'A', { week: 'AACCCOO' })])
    const next = addDays(MONDAY, 7)
    const m = member('a', 'A', { from: next, planned: false })
    m.cells[1] = { ...m.cells[1]!, rostered: true, shift: 'B' }
    const { draft, copied, kept } = copyWeek(noStrokes, from, week([m], next), addDays(next, 1))
    expect([copied, kept]).toEqual([5, 1])
    expect(draft.get(`a ${addDays(next, 2)}`)?.shift).toBe('C')
    expect(draft.has(`a ${next}`)).toBe(false)
  })
  it('takes what has just been painted in the week before, and not what stood there', () => {
    const next = addDays(MONDAY, 7)
    for (const planned of [true, false]) {
      const a = member('a', 'B', { planned })
      const nights = paint(paint(noStrokes, a, a.cells[5]!, { shift: 'C', post: null }), a, a.cells[6]!, { shift: 'C', post: null })
      const { draft } = copyWeek(nights, week([a]), week([member('a', 'B', { from: next, planned: false })], next), MONDAY)
      expect([5, 6].map((d) => draft.get(`a ${addDays(next, d)}`)?.shift)).toEqual(['C', 'C'])
    }
  })
})

describe('warnings', () => {
  it('says nothing about a week that is covered and gives everybody a day off', () => {
    const people = [member('a', 'A', { week: 'AAAAAAO' }), member('b', 'B', { week: 'OBBBBBB' }), member('c', 'C', { week: 'COCCCCC' }), member('d', 'A', { week: 'BCOOOOA' })]
    expect(warningsFor(week(people), noStrokes, MONDAY, 'Main gate')).toEqual([])
  })
  it('says once how many have no day off, and points at a day that can still be given', () => {
    const people = [...full(), member('d', 'A', { week: 'AAAAAAO' }), member('e', 'A', { leave: [1] })]
    const off = (draft = noStrokes) => warningsFor(week(people), draft, addDays(MONDAY, 3), 'Main gate').filter((w) => w.kind === 'off')
    expect(off()).toEqual([{ kind: 'off', day: addDays(MONDAY, 3), userId: 'a', name: 'a', people: 3 }])
    expect(off(paint(noStrokes, people[0]!, people[0]!.cells[5]!, { shift: 'OFF', post: null }))).toMatchObject([{ userId: 'b', people: 2 }])
  })
  it('finds a night followed by a morning, also across the edges of the week', () => {
    const people = [...full(), member('d', 'A', { week: 'OCAOOOC', post: 'Tower lobbies' })]
    const before = week([member('d', 'A', { week: 'OOOOOOC', from: addDays(MONDAY, -7) })], addDays(MONDAY, -7))
    const after = week([member('d', 'A', { from: addDays(MONDAY, 7) })], addDays(MONDAY, 7))
    const rest = warningsFor(week(people), noStrokes, MONDAY, 'Main gate', { before, after }).filter((w) => w.kind === 'rest')
    expect(rest.map((w) => w.day)).toEqual([addDays(MONDAY, 2), addDays(MONDAY, 7)])
  })
  it('finds a gap at the gate even when guards are at work elsewhere', () => {
    const people = [member('a', 'A', { week: 'AAOAAAA' }), member('b', 'B'), member('c', 'C'), member('d', 'A', { post: 'Tower lobbies' })]
    expect(cover(week(people), noStrokes, MONDAY, 'Main gate')).toEqual([{ kind: 'gate', day: addDays(MONDAY, 2), shift: 'A' }])
    const helped = paint(noStrokes, people[3]!, people[3]!.cells[2]!, { shift: 'A', post: 'Main gate' })
    expect(cover(week(people), helped, MONDAY, 'Main gate')).toEqual([])
  })
  it('says once that nobody is there at night, and does not count people on leave', () => {
    const people = [member('a', 'A'), member('b', 'B'), member('c', 'C', { leave: [4] })]
    expect(cover(week(people), noStrokes, MONDAY, 'Main gate')).toEqual([{ kind: 'night', day: addDays(MONDAY, 4) }])
    expect(gateCover(people, noStrokes, 4, 'Main gate').at).toEqual({ A: 1, B: 1, C: 0 })
  })
  it('keeps quiet about days that have passed', () => {
    expect(warningsFor(week([member('a', 'A')]), noStrokes, addDays(MONDAY, 6), 'Main gate').every((w) => w.day === addDays(MONDAY, 6))).toBe(true)
  })
})
