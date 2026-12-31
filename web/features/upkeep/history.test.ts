import { describe, expect, it } from 'vitest'
import { faultOf, numberLines, storyOf } from './history'
import type { Detail, Work } from './words'

const day = (n: number) => new Date(Date.UTC(2026, 11, n, 5))
const check = (n: number, more: Partial<Work> = {}) => ({ id: `w${n}`, planId: 'p', doneAt: day(n), status: 'done', problems: [], note: '', photoId: null, ...more }) as unknown as Work
const fault = (n: number) => ({ id: `t${n}`, createdAt: day(n) }) as unknown as Detail['tickets']['items'][number]
const kinds = (work: Work[], faults: Detail['tickets']['items'] = []) => storyOf(work, faults).map((h) => h.kind)

describe('the story of a machine', () => {
  it('folds a run of clean checks into one line', () => {
    const [run] = storyOf([check(1), check(2), check(3), check(4)], [])
    expect(run).toMatchObject({ kind: 'fine' })
    expect(run!.kind === 'fine' && run!.list.map((w) => w.id)).toEqual(['w4', 'w3', 'w2', 'w1'])
  })
  it('keeps what went wrong on its own, between the clean ones', () => {
    expect(kinds([check(1), check(2), check(3), check(4, { problems: ['x'] }), check(5), check(6), check(7)])).toEqual(['fine', 'check', 'fine'])
  })
  it('tells a failed check and the complaint it raised as one thing', () => {
    const [h, ...rest] = storyOf([check(4, { problems: ['x'], ticketId: 't4' })], [fault(4)])
    expect(rest).toEqual([])
    expect(h).toMatchObject({ kind: 'check', raised: { id: 't4' } })
    // One that somebody else raised in the same minute is a thing of its own.
    expect(kinds([check(4, { problems: ['x'], ticketId: 't9' })], [fault(4)])).toEqual(['check', 'fault'])
  })
  it('leaves the name of the machine out of a complaint on its own page', () => {
    expect(faultOf('Water pump 2, Delivery pressure: 1.4 bar', 'Water pump 2')).toBe('Delivery pressure: 1.4 bar')
    expect(faultOf('Lift A2: 3 problems found', 'Lift A2')).toBe('3 problems found')
    expect(faultOf('Lift 2 has stopped', 'Lift A2')).toBe('Lift 2 has stopped')
  })
  it('breaks a run where something was reported', () => {
    expect(kinds([check(1), check(2), check(3), check(8), check(9), check(10)], [fault(5)])).toEqual(['fine', 'fault', 'fine'])
  })
  it('shows a couple of clean checks as they are, and never folds one that has a note or a photo', () => {
    expect(kinds([check(1), check(2)])).toEqual(['check', 'check'])
    expect(kinds([check(1), check(2), check(3, { note: 'Changed the belt' }), check(4), check(5)])).toEqual(['check', 'check', 'check', 'check', 'check'])
  })
  it('does not mix two plans in one run', () => {
    expect(kinds([check(1), check(2), check(3), check(4, { planId: 'q' }), check(5, { planId: 'q' }), check(6, { planId: 'q' })])).toEqual(['fine', 'fine'])
  })
  it('counts something left out as part of the story', () => {
    expect(kinds([check(1), check(2, { status: 'skipped' }), check(3)])).toEqual(['check', 'check', 'check'])
  })
})

describe('the readings of a machine', () => {
  const read = (n: number, ...numbers: [label: string, value: number, max?: number][]) => ({ doneAt: day(n), numbers: numbers.map(([label, value, max]) => ({ id: label, label, kind: 'number' as const, unit: 'bar', min: 0, max, value })) }) as Parameters<typeof numberLines>[0][number]
  it('are one line each, oldest first, with a gap where a check did not ask', () => {
    const lines = numberLines([read(5, ['Oil', 3, 6], ['Heat', 70]), read(4), read(3, ['Oil', 2, 5])])
    expect(lines.map((l) => [l.item.label, l.values, l.item.max])).toEqual([['Oil', [2, 3], 6], ['Heat', [null, 70], undefined]])
    expect(lines[0]!.days).toEqual(['2026-12-03', '2026-12-05'])
  })
  it('go back fourteen checks and no further', () => {
    const [line] = numberLines(Array.from({ length: 20 }, (_, i) => read(25 - i, ['Oil', 25 - i])))
    expect([line!.values.length, line!.values[0], line!.values.at(-1)]).toEqual([14, 12, 25])
  })
})
