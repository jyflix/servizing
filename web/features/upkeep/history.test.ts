import { describe, expect, it } from 'vitest'
import { faultOf, storyOf } from './history'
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
    const [h, ...rest] = storyOf([check(4, { problems: ['x'] })], [fault(4)])
    expect(rest).toEqual([])
    expect(h).toMatchObject({ kind: 'check', raised: { id: 't4' } })
    expect(kinds([check(4, { problems: ['x'] })], [fault(5)])).toEqual(['fault', 'check'])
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
