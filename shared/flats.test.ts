import { describe, expect, it } from 'vitest'
import { flatFinder, flatsNamed, labelParts, orList, plainLabel } from './flats'

const flats = ['A-101', 'A-301', 'A-1301', 'B-301', 'B-904', 'A1-101', 'A-1101', 'V-12'].map((label) => ({ label }))
const find = flatFinder(flats)
const labels = (written: string) => find(written).map((f) => f.label)
/** Twelve floors of four flats in every tower. */
const society = (...towers: string[]) => towers.flatMap((t) => Array.from({ length: 48 }, (_, i) => ({ label: `${t}-${Math.floor(i / 4) + 1}0${(i % 4) + 1}` })))

describe('the flat somebody means', () => {
  it.each([
    ['B-904', 'B-904'], ['b904', 'B-904'], [' b 904 ', 'B-904'], ['B/904', 'B-904'], ['904 B', 'B-904'], ['904-b', 'B-904'], ['Flat no. 904, Tower B', 'B-904'], ['Tower B 904', 'B-904'], ['B wing 904', 'B-904'],
    ['फ़्लैट B 904', 'B-904'], ['904', 'B-904'], ['flat 12', 'V-12'], ['A-1301', 'A-1301'], ['Flat904', 'B-904'], ['फ्लैट बी ९०४', 'B-904'], ['बी904', 'B-904'], ['टावर बी, 904 में', 'B-904'],
  ])('reads %s as %s', (written, label) => expect(labels(written)).toEqual([label]))

  it('does not guess', () => {
    // Two towers have a 301, and the 1301 is not meant.
    expect(labels('301')).toEqual(['A-301', 'B-301'])
    expect(labels('A1101')).toEqual(['A1-101', 'A-1101'])
    expect(labels('A1-101')).toEqual(['A1-101'])
    for (const nothing of ['', ' ', 'flat', 'Tower A', 'B-905', '4', 'Z 904', 'B-904 के बाहर', 'लिफ्ट 904', 'खंभा 12']) expect(labels(nothing), nothing).toEqual([])
  })
  it('asks where digits alone could be two flats, and takes none for the other', () => {
    const read = (towers: string[], written: string) => flatFinder(towers.flatMap((t) => ['204', '1204'].map((n) => ({ label: `${t}-${n}` }))))(written).map((f) => f.label)
    for (const written of ['1204', 'Flat no. 1204', '#1204']) expect(read(['T1', 'T2'], written)).toEqual(['T1-1204', 'T2-1204', 'T1-204'])
    expect(read(['1', '2'], 'Flat no. 1204')).toEqual(['1-1204', '2-1204', '1-204'])
    expect([read(['T1', 'T2'], '1-204'), read(['T1', 'T2'], '1/1204'), read(['A', 'B'], '1-204')]).toEqual([['T1-204'], ['T1-1204'], []])
    expect([read(['Block A', 'Block B'], 'A-204'), read(['Block A', 'Block B'], '1204 b')]).toEqual([['Block A-204'], ['Block B-1204']])
    expect([read(['गंगा', 'यमुना'], 'गंगा 204'), read(['गंगा', 'यमुना'], 'फ्लैट यमुना-1204')]).toEqual([['गंगा-204'], ['यमुना-1204']])
  })
  it('says which it could be', () => {
    expect(orList(['A-301'])).toBe('A-301')
    expect(orList(['A-301', 'B-301'])).toBe('A-301 or B-301')
    expect(orList(['A-1', 'B-1', 'C-1', 'D-1', 'E-1'])).toBe('A-1, B-1, C-1 or another')
  })
  it('looks for a flat as it is typed, and for none where something else has that number', () => {
    expect(['B-904', 'b 90', 'flat 904', 'फ्लैट नं 9', 'flat', 'लिफ्ट 2', '- /', '1a', '904 B'].map(labelParts)).toEqual([['B904'], ['B90'], ['904'], ['नं9'], ['FLAT'], ['लिफ्ट2'], [], ['1A', 'A1'], ['904B', 'B904']])
    expect(['B–904', 'बी ९०४', 'B-904 के सामने'].map(plainLabel)).toEqual(['B904', 'B904', 'B904केसामने'])
  })
})

describe('a place that is somebody’s home', () => {
  const towers = { letters: society('A', 'B', 'C', 'D'), numbered: society('T1', 'T2'), blocks: society('Block A', 'Block B'), digits: society('1', '2', '3'), alone: society('A') }
  const named = (written: string, where: keyof typeof towers = 'letters') => flatsNamed(towers[where])(written).map((f) => f.label)

  it.each([
    'B-904', 'b904', 'B 904 bathroom', 'flat B-904 kitchen', 'B904, hall', 'B-904 balcony', 'inside B-904', 'In flat B-904', 'at B 904', 'B-904 (Sharma)', 'Mrs Sharma, B-904', 'शर्मा जी B-904', 'B-904 main door', 'B-904, 9th floor', '9th floor B-904',
    'Flat 904 B wing', 'B Tower 904', '904, B', 'B - 904.', 'B-९०४', 'बी-904', 'बी 904', 'फ्लैट बी ९०४', 'B-904 का बाथरूम', 'B-904 में पानी', 'b-904 ka bathroom', 'flat number 904 tower B', 'Flat B904 ke bathroom mein', 'Door no B-904', 'Tower-B Flat-904', 'B.904', 'Block B, Flat No. 904',
  ])('sees the home in "%s"', (written) => expect(named(written)).toEqual(['B-904']))

  it('leaves it to them where it can be several', () => {
    const all = ['A-904', 'B-904', 'C-904', 'D-904']
    for (const written of ['904', 'Flat 904', '#904', 'flat no 904 kitchen', 'फ्लैट 904']) expect(named(written), written).toEqual(all)
    expect([named('B-904 and B-905'), named('B-904 and C-904'), named('A 904 B 903'), named('904', 'alone')]).toEqual([['B-904'], ['B-904', 'C-904'], ['A-904', 'B-903'], ['A-904']])
    expect([named('T1-904 kitchen', 'numbered'), named('1-904 kitchen', 'digits'), named('Flat A 904, hall', 'blocks')]).toEqual([['T1-904'], ['1-904'], ['Block A-904']])
  })

  it.each([
    'Gate 2', 'Gate no. 2', '2nd gate', 'Lift 2, Tower B', 'Tower B lift 2', 'Basement 1', 'Basement 1, slot 204', 'B1', 'B2 parking', 'Near 101', 'Outside B-904', 'Opposite B-904', 'In front of B-904', 'Next to flat 904', 'Stairs near B-904', 'B-904 corridor', 'Tower A 3rd floor', 'Tower B, floor 9', 'Tower 2', 'Block 2', 'T2', 'T2 lobby', '3rd floor', 'Level 3', 'Pole 12', 'Street light 101', 'Meter 101', 'Slot 204', 'CP-101', 'DG 101', 'Camera 101',
    'गेट 2', 'गेट नंबर 2', 'लिफ्ट 2', 'बेसमेंट 1', 'B-904 के बाहर', 'B-904 के सामने', 'बी 904 के पास', 'फ्लैट B-904 के ऊपर छत', 'टावर B की लिफ्ट 2', 'टावर B तीसरी मंज़िल', 'पार्किंग B-904', 'टावर A 101 के पास सीढ़ी', 'खंभा 101', 'B-904 ke bahar', '904 ke samne', 'Tower A lobby', '',
  ])('leaves "%s" a place, whatever the towers are called', (written) => {
    for (const where of Object.keys(towers) as (keyof typeof towers)[]) expect(named(written, where), where).toEqual([])
  })
})
