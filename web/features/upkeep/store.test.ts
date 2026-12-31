import { describe, expect, it } from 'vitest'
import { byNeed, canTakeBack, GIVEN, lastsFor, MISTAKE, toBuy, type Item } from './store'

const item = (name: string, qty: number, reorderAt: number) => ({ id: name, name, qty, reorderAt, low: qty <= reorderAt }) as Item
const NOW = Date.UTC(2026, 11, 31)
const used = (daysAgo: number, n: number, more: object = {}) => ({ delta: -n, reason: 'used' as const, note: '', createdAt: new Date(NOW - daysAgo * 86_400_000), ...more })

describe('the store', () => {
  it('puts what is running out first, measured against its own level', () => {
    expect([item('lock', 4, 2), item('bulb', 5, 12), item('cartridge', 0, 2), item('sand', 3, 0)].sort(byNeed).map((x) => x.name)).toEqual(['cartridge', 'bulb', 'lock', 'sand'])
  })
  it('asks for enough to fill the shelf', () => {
    expect(toBuy({ qty: 5, reorderAt: 12 })).toBe(31)
    expect(toBuy({ qty: 0, reorderAt: 0 })).toBe(1)
  })
  it('says how long it lasts from what has really gone out', () => {
    expect(lastsFor(10, [used(1, 2), used(10, 2), used(20, 6)], NOW)).toBe(20)
    expect(lastsFor(10, [used(1, 2), used(5, 2, { reason: 'corrected', note: `${GIVEN}Daily use` }), used(20, 6)], NOW)).toBe(20)
  })
  it('says nothing when too little has gone out to know', () => {
    expect(lastsFor(10, [used(1, 2), used(10, 2)], NOW)).toBeNull()
    expect(lastsFor(10, [used(1, 2), used(2, 2), used(3, 2)], NOW)).toBeNull()
    expect(lastsFor(10, [used(1, 2), used(12, 2), used(20, 1, { reason: 'corrected', note: 'Counted' })], NOW)).toBeNull()
  })
})

it('lets a slip be taken back for a quarter of an hour, by whoever made it', () => {
  const now = Date.parse('2026-12-31T12:00:00Z')
  const move = (minutes: number, more: object = {}) => ({ reason: 'corrected' as const, note: 'Given out: Daily use', by: 'Anil', createdAt: new Date(now - minutes * 60_000), ...more })
  expect(canTakeBack(move(2), 'Anil', now)).toBe(true)
  expect(canTakeBack(move(20), 'Anil', now)).toBe(false)
  expect(canTakeBack(move(2), 'Farah', now)).toBe(false)
  // A part on a job is on somebody's bill, and what was taken back is not taken back again.
  expect(canTakeBack(move(2, { reason: 'used' }), 'Anil', now)).toBe(false)
  expect(canTakeBack(move(2, { note: MISTAKE }), 'Anil', now)).toBe(false)
})
