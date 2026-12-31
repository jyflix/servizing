import { describe, expect, it } from 'vitest'
import { atTime } from '@shared/time'
import { drawnOf, keptOf, linesOf } from './strip'
import type { Plan, Work } from './words'

const TODAY = '2026-12-31'
const UNTIL = '2027-01-07'
const plan = (id: string, everyDays: number, nextOn: string, more: Partial<Plan> = {}) => ({ id, everyDays, nextOn, active: true, title: id, asset: id, kind: 'pump', place: '', ...more }) as unknown as Plan
const order = (planId: string, dueOn: string, status: Work['status'], doneOn?: string, problems: string[] = []) => ({ id: `${planId}-${dueOn}`, planId, title: planId, asset: planId, dueOn, status, problems, doneAt: doneOn ? atTime(doneOn, '10:00') : null }) as unknown as Work
const marks = (p: Plan, work: Work[]) => linesOf([p], work, TODAY, UNTIL)[0]!.marks.map((m) => `${m.day.slice(5)} ${m.kind}`)

describe('the marks of a plan', () => {
  it('tells what was done on its day from what was done late', () => {
    const [line] = linesOf([plan('a', 7, '2027-01-04')], [order('a', '2026-12-21', 'done', '2026-12-21'), order('a', '2026-12-28', 'done', '2026-12-30', ['x'])], TODAY, UNTIL)
    expect(line!.marks.slice(0, 2)).toMatchObject([{ kind: 'done', wrong: false }, { kind: 'late', day: '2026-12-28', to: '2026-12-30', wrong: true }])
  })
  it('stretches what is still waiting to today, and rings what is due today', () => {
    expect(marks(plan('a', 14, '2026-12-28'), [order('a', '2026-12-28', 'due')])).toEqual(['12-28 overdue'])
    expect(marks(plan('a', 14, TODAY), [order('a', TODAY, 'in_progress')])).toEqual(['12-31 today'])
  })
  it('finds the rounds that nobody did, from the gap they left', () => {
    // The one of the 20th was done on the 23rd, so the 21st and the 22nd were passed over.
    expect(marks(plan('a', 1, '2027-01-01'), [order('a', '2026-12-20', 'done', '2026-12-23'), order('a', '2026-12-23', 'done', '2026-12-23')])).toEqual(expect.arrayContaining(['12-21 missed', '12-22 missed']))
  })
  it('does not call it missed when somebody moved the date', () => {
    expect(marks(plan('a', 7, '2027-01-02'), [order('a', '2026-12-20', 'done', '2026-12-20'), order('a', '2026-12-30', 'done', '2026-12-30')]).filter((m) => m.includes('missed'))).toEqual([])
  })
  it('looks ahead to the end of what is shown, without repeating what is already put up', () => {
    expect(marks(plan('a', 2, '2027-01-01'), [order('a', '2027-01-01', 'due')])).toEqual(['01-01 due', '01-03 ahead', '01-05 ahead', '01-07 ahead'])
    expect(marks(plan('a', 30, '2027-02-10'), [])).toEqual([])
    expect(marks(plan('a', 2, '2027-01-01', { active: false }), [order('a', '2026-12-30', 'done', '2026-12-30')])).toEqual(['12-30 done'])
  })
})

it('draws a late round once, not again for the days it covers', () => {
  const [line] = linesOf([plan('a', 1, '2027-01-01')], [order('a', '2026-12-20', 'done', '2026-12-23'), order('a', '2026-12-26', 'done', '2026-12-26')], TODAY, UNTIL)
  expect(drawnOf(line!.marks, '2026-12-18', '2026-12-28').map((m) => `${m.day.slice(8)} ${m.kind}`)).toEqual(['20 late', '24 missed', '25 missed', '26 done', '27 missed', '28 missed'])
  expect(drawnOf(line!.marks, '2026-12-01', '2026-12-10')).toEqual([])
})

describe('the order of the plans', () => {
  it('puts the longest overdue first, then today, then what comes next', () => {
    const plans = [plan('later', 30, '2027-01-20'), plan('soon', 7, '2027-01-02'), plan('today', 7, TODAY), plan('bad', 7, '2026-12-28'), plan('worse', 7, '2026-12-20')]
    const work = [order('bad', '2026-12-28', 'due'), order('worse', '2026-12-20', 'due'), order('today', TODAY, 'due')]
    expect(linesOf(plans, work, TODAY, UNTIL).map((l) => l.key)).toEqual(['worse', 'bad', 'today', 'soon', 'later'])
  })
  it('puts what somebody could not do above everything else, until it is answered', () => {
    const back = { by: 'Raju', byId: 'u1', at: atTime(TODAY, '10:40'), reason: 'The room is locked', mine: false }
    const plans = [plan('worse', 7, '2026-12-20'), plan('locked', 7, TODAY), plan('left out', 7, '2027-01-07')]
    const work = [order('worse', '2026-12-20', 'due'), { ...order('locked', TODAY, 'due'), back }, { ...order('left out', TODAY, 'skipped'), back }]
    const lines = linesOf(plans, work, TODAY, UNTIL)
    expect(lines.map((l) => [l.key, l.returned?.id ?? null])).toEqual([['locked', `locked-${TODAY}`], ['worse', null], ['left out', null]])
  })
  it('keeps work whose plan is gone, and drops a stopped plan with nothing to show', () => {
    expect(linesOf([plan('old', 7, '2026-01-01', { active: false })], [order('lost', '2026-12-29', 'done', '2026-12-29')], TODAY, UNTIL).map((l) => l.key)).toEqual(['lost'])
  })
})

it('counts what was done on its day', () => {
  const lines = linesOf([plan('a', 1, '2027-01-01')], [order('a', '2026-12-28', 'done', '2026-12-28'), order('a', '2026-12-29', 'done', '2026-12-30'), order('a', '2026-12-30', 'done', '2026-12-30'), order('a', TODAY, 'due')], TODAY, UNTIL)
  expect(keptOf(lines, '2026-12-01', TODAY)).toEqual({ kept: 2, of: 3 })
})
