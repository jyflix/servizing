import { describe, expect, it } from 'vitest'
import { byDay, figure, isWild, perHour, sideIn, usualOf, worthAsking } from './readings'
import type { Reading } from './words'

const points = (...values: number[]) => values.map((value, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, value, note: '', by: null }))
const of = (kind: Reading['kind'], ...values: number[]) => ({ kind, points: points(...values) })

describe('what is usual', () => {
  it('comes from the readings themselves, and one wild day does not stretch it', () => {
    const band = usualOf(of('grid_kwh', 2500, 2600, 2550, 2700, 2650, 2580, 2620, 2540, 2610, 9000))!
    expect(band.from).toBeLessThanOrEqual(2540)
    expect(band.to).toBeLessThan(4000)
    expect(sideIn(9000, band)).toBe('high')
    expect(sideIn(2600, band)).toBe('usual')
    expect(sideIn(1200, band)).toBe('low')
  })
  it('does not call the ordinary ups and downs of a month unusual', () => {
    const month = Array.from({ length: 30 }, (_, i) => 2450 + ((i * 7919) % 570))
    const band = usualOf(of('grid_kwh', ...month))
    expect(month.filter((v) => sideIn(v, band) !== 'usual')).toEqual([])
  })
  it('never worries about more sun', () => {
    expect(worthAsking('solar_kwh', 900, { from: 100, to: 300 })).toBe('usual')
    expect(worthAsking('solar_kwh', 20, { from: 100, to: 300 })).toBe('low')
    expect(worthAsking('grid_kwh', 900, { from: 100, to: 300 })).toBe('high')
  })
  it('starts at nothing for what does not happen every day', () => {
    expect(usualOf(of('dg_hours', 0, 1, 0, 2, 0, 0, 1, 2, 0, 1))).toEqual({ from: 0, to: 3 })
  })
  it('is no matter of habit for what comes out of the tap', () => {
    const weak = of('chlorine_ppm', ...Array.from({ length: 20 }, () => 0.1))
    expect(usualOf(weak)).toEqual({ from: 0.2, to: 1 })
    expect([0.1, 0.2, 0.6, 1, 1.4].map((v) => sideIn(v, usualOf(weak)))).toEqual(['low', 'usual', 'usual', 'usual', 'high'])
    expect([30, 40, 100].map((v) => sideIn(v, usualOf(of('tank_pct', 90))))).toEqual(['low', 'usual', 'usual'])
  })
  it('asks once more when a digit is too many or a point is missing', () => {
    const chlorine = usualOf(of('chlorine_ppm'))
    expect([0, 0.3, 1.5, 4].map((v) => isWild('chlorine_ppm', v, chlorine))).toEqual([true, false, false, true])
    expect([5, 7, 30].map((v) => isWild('tankers', v, { from: 0, to: 3 }))).toEqual([false, false, true])
    expect(isWild('grid_kwh', 26000, { from: 2400, to: 3000 })).toBe(true)
    expect(isWild('grid_kwh', 26000, null)).toBe(false)
  })
  it('is not claimed from a handful of days', () => {
    expect(usualOf(of('water_kl', 80, 82, 85))).toBeNull()
    expect(sideIn(500, null)).toBe('usual')
  })
})

it('shows a figure with its commas and its half hour', () => {
  expect([0, 1.5, 100, 2610, 123456.25, 0.333, 12.999].map(figure)).toEqual(['0', '1.5', '100', '2,610', '1,23,456.25', '0.33', '13'])
})

it('leaves a gap where nobody wrote anything', () => {
  expect(byDay(of('water_kl', 80, 82), ['2026-12-01', '2026-12-02', '2026-12-03'])).toEqual([80, 82, null])
})

describe('diesel for every hour', () => {
  it('finds the day on which more was taken than the hours explain', () => {
    const { usual, odd } = perHour([17, 34, 68, 17, 60, 0], [1, 2, 4, 1, 2, 0])
    expect(usual).toBe(17)
    expect(odd).toEqual([4])
  })
  it('asks about diesel on a day the generator did not run', () => {
    expect(perHour([17, 34, 40, 34], [1, 2, 0, 2]).odd).toEqual([2])
  })
  it('says nothing when it has hardly run', () => {
    expect(perHour([17, null], [1, 2])).toMatchObject({ usual: null, odd: [] })
  })
})
