import { describe, expect, it } from 'vitest'
import { along, dialFor, sideOf, typed } from './dial'

describe('the face of a gauge', () => {
  it('leaves room on both sides of what is allowed, in steps people know', () => {
    const d = dialFor({ min: 2, max: 4, unit: 'bar' })!
    expect(d.lo).toBeLessThan(2)
    expect(d.hi).toBeGreaterThan(4)
    expect(d.ticks[0]).toBe(d.lo)
    expect(d.ticks.at(-1)).toBe(d.hi)
    expect(d.ticks.length).toBeLessThanOrEqual(9)
    expect([d.from, d.to]).toEqual([2, 4])
  })
  it('does not go below zero when the range does not', () => {
    expect(dialFor({ min: 0, max: 8, unit: 'mm' })!.lo).toBe(0)
    expect(dialFor({ min: 0.2, max: 1, unit: 'ppm' })!.lo).toBe(0)
  })
  it('goes below zero when the range does', () => {
    expect(dialFor({ min: -5, max: 5 })!.lo).toBeLessThan(-5)
  })
  it('ends a percentage at a hundred', () => {
    expect(dialFor({ min: 40, max: 100, unit: '%' })).toMatchObject({ lo: 0, hi: 100 })
  })
  it('works with one end open, and gives nothing without a range', () => {
    expect(dialFor({ min: 3 })).toMatchObject({ lo: 0, from: 3 })
    expect(dialFor({ max: 60 })).toMatchObject({ lo: 0, to: 60 })
    expect(dialFor({})).toBeNull()
  })
  it('keeps small steps exact', () => {
    const d = dialFor({ min: 7.2, max: 7.8 })!
    expect(d.ticks.every((v) => String(v).length <= 4)).toBe(true)
  })
  it('rests the needle just past the end when a value is off the scale', () => {
    const d = dialFor({ min: 2, max: 4 })!
    expect(along(d, 100)).toBeCloseTo(1.035)
    expect(along(d, -100)).toBeCloseTo(-0.035)
    expect(along(d, (d.lo + d.hi) / 2)).toBeCloseTo(0.5)
  })
})

describe('what was typed', () => {
  it('is a number as soon as it can be', () => {
    expect(typed('')).toBeNull()
    expect(typed('.')).toBeNull()
    expect(typed('3.')).toBe(3)
    expect(typed('.5')).toBe(0.5)
    expect(typed('-2')).toBe(-2)
    expect(typed('-')).toBeNull()
  })
  it('is judged by the range, ends included', () => {
    expect(sideOf({ min: 2, max: 4 }, 2)).toBe('fine')
    expect(sideOf({ min: 2, max: 4 }, 4)).toBe('fine')
    expect(sideOf({ min: 2, max: 4 }, 1.9)).toBe('low')
    expect(sideOf({ max: 4 }, 4.1)).toBe('high')
    expect(sideOf({}, 9999)).toBe('fine')
  })
})
