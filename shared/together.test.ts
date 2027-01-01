import { describe, expect, it } from 'vitest'
import { same, together } from './together'

describe('two people change the same thing at once', () => {
  it('keeps what each has changed, and mine where both have', () => {
    const was = { ring: 60, phone: '100', stay: { delivery: 30, cab: 30 } }
    expect(together(was, { ...was, ring: 90 }, { ...was, phone: '101' }, 1)).toEqual({ ...was, ring: 90, phone: '101' })
    expect(together(was, { ...was, ring: 90 }, { ...was, ring: 45 }, 1).ring).toBe(90)
    expect(together(was, was, { ...was, ring: 45 }, 1).ring).toBe(45)
    // One box each, out of a group of boxes.
    const [mine, theirs] = [{ ...was, stay: { delivery: 90, cab: 30 } }, { ...was, stay: { delivery: 30, cab: 45 } }]
    expect(together(was, mine, theirs, 2).stay).toEqual({ delivery: 90, cab: 45 })
  })

  it('never puts one thing together from two halves', () => {
    const was = { payee: 'Gulmohar', bank: { account: '111111111', ifsc: 'AAAA0000001' } }
    const mine = { ...was, bank: { account: '222222222', ifsc: 'AAAA0000001' } }
    const theirs = { payee: 'Gulmohar Greens', bank: { account: '111111111', ifsc: 'BBBB0000002' } }
    expect(together(was, mine, theirs, 1)).toEqual({ payee: 'Gulmohar Greens', bank: mine.bank })
  })

  it('takes out what one has taken out, and keeps what the other has added', () => {
    const was = { lift: { respond: 30 }, paint: { respond: 60 } }
    expect(together(was, { paint: { respond: 60 } }, { ...was, tap: { respond: 90 } }, 1)).toEqual({ paint: { respond: 60 }, tap: { respond: 90 } })
    expect(together(was, { ...was, tap: { respond: 90 } }, { lift: { respond: 30 } }, 1)).toEqual({ lift: { respond: 30 }, tap: { respond: 90 } })
    expect(together({ bank: null }, { bank: { account: '1' } }, { bank: null }, 1)).toEqual({ bank: { account: '1' } })
  })

  it('puts lists together by what is in them', () => {
    const was = ['Main', 'Back', 'Side']
    expect(together(was, [...was, 'North'], [...was, 'School'], 1)).toEqual(['Main', 'Back', 'Side', 'North', 'School'])
    expect(together(was, [...was, 'North'], [...was, 'North'], 1)).toEqual([...was, 'North'])
    // A new name stands where the old one stood.
    expect(together(was, ['Main', 'East', 'Side'], [...was, 'School'], 1)).toEqual(['Main', 'East', 'Side', 'School'])
    expect(together(was, [...was, 'School'], ['Main', 'East', 'Side'], 1)).toEqual(['Main', 'East', 'Side', 'School'])
    expect(together(was, ['Main', 'Side'], ['Back', 'Side', 'School'], 1)).toEqual(['Side', 'School'])
    // Two names for one gate: both are there, for somebody to choose.
    expect(together(was, ['Main', 'East', 'Side'], ['Main', 'West', 'Side'], 1).toSorted()).toEqual(['East', 'Main', 'Side', 'West'])
    expect(together([], ['North'], ['School'], 1).toSorted()).toEqual(['North', 'School'])
  })

  it('follows whoever has changed the order of a list', () => {
    const was = ['Main', 'Back', 'Side']
    expect(together(was, [...was, 'North'], ['Side', 'Main', 'Back'], 1)).toEqual(['Side', 'Main', 'Back', 'North'])
    expect(together(was, ['Side', 'Main', 'Back'], [...was, 'School'], 1)).toEqual(['Side', 'Main', 'Back', 'School'])
    expect(together(was, ['Side', 'Main', 'Back'], ['Back', 'Main', 'Side'], 1)).toEqual(['Side', 'Main', 'Back'])
  })

  it('does not take another order of the fields for a change', () => {
    expect(same({ respond: 1, resolve: [{ a: 1, b: 2 }] }, { resolve: [{ b: 2, a: 1 }], respond: 1 })).toBe(true)
    expect(same({ a: undefined }, {})).toBe(true)
    expect(same({ a: null }, {})).toBe(false)
    expect(same([1, 2], [2, 1])).toBe(false)
    expect(same('1', 1)).toBe(false)
    expect(together({ a: 1, b: 2 }, { b: 2, a: 1 }, { a: 1, b: 3 }, 0)).toEqual({ a: 1, b: 3 })
  })
})
