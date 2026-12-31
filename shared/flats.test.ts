import { describe, expect, it } from 'vitest'
import { flatFinder, orList } from './flats'

const flats = ['A-101', 'A-301', 'A-1301', 'B-301', 'B-904', 'A1-101', 'A-1101', 'V-12'].map((label) => ({ label }))
const find = flatFinder(flats)
const labels = (written: string) => find(written).map((f) => f.label)

describe('the flat somebody means', () => {
  it.each([
    ['B-904', 'B-904'], ['b904', 'B-904'], [' b 904 ', 'B-904'], ['B/904', 'B-904'], ['904 B', 'B-904'], ['904-b', 'B-904'], ['Flat no. 904, Tower B', 'B-904'], ['Tower B 904', 'B-904'], ['B wing 904', 'B-904'],
    ['फ़्लैट B 904', 'B-904'], ['904', 'B-904'], ['flat 12', 'V-12'], ['A-1301', 'A-1301'],
  ])('reads %s as %s', (written, label) => expect(labels(written)).toEqual([label]))

  it('does not guess', () => {
    // Two towers have a 301, and the 1301 is not meant.
    expect(labels('301')).toEqual(['A-301', 'B-301'])
    expect(labels('A1101')).toEqual(['A1-101', 'A-1101'])
    expect(labels('A1-101')).toEqual(['A1-101'])
    for (const nothing of ['', ' ', 'flat', 'Tower A', 'B-905', '4', 'Z 904']) expect(labels(nothing)).toEqual([])
  })
  it('says which it could be', () => {
    expect(orList(['A-301'])).toBe('A-301')
    expect(orList(['A-301', 'B-301'])).toBe('A-301 or B-301')
    expect(orList(['A-1', 'B-1', 'C-1', 'D-1', 'E-1'])).toBe('A-1, B-1, C-1 or another')
  })
})
