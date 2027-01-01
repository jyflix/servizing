import { describe, expect, it } from 'vitest'
import { callOf, isRinging, whoseTurn } from './turn'

const NOW = Date.parse('2026-12-10T11:00:00Z')
/** A visitor who was asked about `ago` seconds ago, and whose ring goes for 45. */
const visit = (id: string, ago: number, more: { rings?: number; status?: 'waiting' | 'no_reply' } = {}) => ({
  id,
  rings: 1,
  status: 'waiting' as const,
  askedAt: new Date(NOW - ago * 1000),
  ringUntil: new Date(NOW + (45 - ago) * 1000),
  ...more,
})
type Visit = ReturnType<typeof visit> | (Omit<ReturnType<typeof visit>, 'status'> & { status: 'waiting' | 'no_reply' })
const turn = (list: Visit[], how: Partial<Parameters<typeof whoseTurn>[1]> = {}) => {
  const { first, after } = whoseTurn(list, { now: NOW, away: new Set(), met: new Set(list.map(callOf)), wanted: null, shown: null, held: false, sent: new Set(), ...how })
  return [first?.id ?? null, after]
}

describe('whose question has the screen', () => {
  it('is that of whoever rings now, also while an older one that nobody answered is still open', () => {
    const [late, now] = [visit('late', 200, { status: 'no_reply' }), visit('now', 5)]
    expect(turn([late, now], { shown: 'late' })).toEqual(['now', 1])
    // Somebody had opened the older one themselves. It comes back once the new one has been answered.
    expect(turn([late, now], { shown: 'late', wanted: 'late' })).toEqual(['now', 1])
    expect(turn([late], { shown: 'now', wanted: 'late' })).toEqual(['late', 0])
  })

  it('stays with the one that is being read while two ring at once', () => {
    const two = [visit('first', 30), visit('second', 10)]
    expect(turn(two)).toEqual(['first', 1])
    expect(turn(two, { shown: 'second' })).toEqual(['second', 1])
    // From the alert on the phone somebody has chosen whom they want to see.
    expect(turn(two, { shown: 'first', wanted: 'second' })).toEqual(['second', 1])
  })

  it('goes to the next as soon as a ring is over, whatever the server has written down by then', () => {
    const [over, goes] = [visit('over', 46), visit('goes', 20)]
    expect(isRinging(over, NOW)).toBe(false)
    expect(turn([over, goes], { shown: 'over' })).toEqual(['goes', 1])
  })

  it('goes to the one who came last when none rings any more', () => {
    const three = [visit('a', 300, { status: 'no_reply' }), visit('b', 200, { status: 'no_reply' }), visit('c', 100, { status: 'no_reply' })]
    expect(turn(three)).toEqual(['c', 2])
    expect(turn(three, { shown: 'b' })).toEqual(['b', 2])
    expect(turn(three, { shown: 'b', wanted: 'a' })).toEqual(['a', 2])
  })

  it('is nobody\'s for a ring that was over before this page was opened, unless somebody opens it', () => {
    const old = visit('old', 400, { status: 'no_reply' })
    expect(turn([old], { met: new Set() })).toEqual([null, 0])
    expect(turn([old], { met: new Set(), wanted: 'old' })).toEqual(['old', 0])
  })

  it('leaves out what was put away, until the guard rings again', () => {
    const v = visit('v', 10)
    const away = new Set([callOf(v)])
    expect(turn([v], { away })).toEqual([null, 0])
    expect(turn([v], { away, wanted: 'v' })).toEqual(['v', 0])
    expect(turn([{ ...v, rings: 2 }], { away })).toEqual(['v', 0])
  })

  it('goes to everybody else while an answer is on a slow line, and nobody has to come after one that is given', () => {
    const [first, second, old] = [visit('first', 30), visit('second', 10), visit('old', 200, { status: 'no_reply' })]
    const sent = new Set(['first'])
    expect(turn([first, second], { shown: 'first', sent })).toEqual(['second', 0])
    expect(turn([first, old], { shown: 'first', sent })).toEqual(['old', 0])
    expect(turn([first], { shown: 'first', sent })).toEqual(['first', 0])
    // Somebody wants to see how it stands.
    expect(turn([first, second], { wanted: 'first', sent })).toEqual(['second', 0])
    expect(turn([first], { away: new Set([callOf(first)]), wanted: 'first', sent })).toEqual(['first', 0])
  })

  it('brings up nothing over the button for an SOS that was not asked for there', () => {
    const two = [visit('first', 30), visit('second', 10)]
    expect(turn(two, { held: true })).toEqual([null, 0])
    expect(turn(two, { held: true, wanted: 'second' })).toEqual(['second', 0])
  })
})
