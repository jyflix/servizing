import { describe, expect, it } from 'vitest'
import { compose } from '@server/db/seed/index'
import { placeHi } from './placeWords'
import { itemHi, unitHi } from './storeWords'
import { nameHi, phraseHi, raisedHi } from './upkeepWords'

/** A word of English that nobody who only reads Hindi would know. What is printed on the thing itself stays. */
const english = (s: string) => /[a-z]{3,}/i.test(s.replace(/\b(LED|MCB)\b/g, ''))

describe('what the crew reads', () => {
  it('is in Hindi for everything there is in the sample societies', async () => {
    const rows = await compose(new Date('2026-12-31T06:00:00Z'))
    const left = new Set<string>()
    const check = (text: string | undefined, hi: (s: string) => string) => void (text && english(hi(text)) && left.add(text))
    for (const a of rows.assets) {
      check(a.name, nameHi)
      check(a.place, placeHi)
    }
    for (const p of rows.upkeepPlans) for (const text of [p.title, ...p.checklist.map((c) => c.label)]) check(text, phraseHi)
    for (const i of rows.stockItems) {
      check(i.name, itemHi)
      check(i.unit, unitHi)
    }
    expect([...left]).toEqual([])
  })
  it('is in Hindi for a complaint that came out of a check, and not touched when somebody wrote it', () => {
    expect(['Borewell pump: 2 problems found', 'Water pump 2, Delivery pressure: 1.4 bar, should be 2 to 5 bar', 'Leak round: risers and terrace pipes, Tower A, both risers: not OK'].map(raisedHi)).toEqual([
      'बोरवेल पंप: 2 चीज़ें ठीक नहीं', 'पानी का पंप 2, पंप का प्रेशर: 1.4 bar, होना चाहिए 2 से 5 bar', 'लीकेज की जांच: राइज़र और छत के पाइप, टावर A, दोनों राइज़र पाइप: ठीक नहीं',
    ])
    expect(raisedHi('Ramesh Kumar found this during "Weekly check".\nMotor current: 21 amp, should be 8 to 16 amp (I read it twice)\nNo leak at the joints: not OK\nBring the long ladder')).toBe(
      'Ramesh Kumar को यह "हफ़्ते की जांच" में मिला।\nमोटर का करंट: 21 amp, होना चाहिए 8 से 16 amp (दो बार देखा, यही है)\nजोड़ों से पानी नहीं टपक रहा: ठीक नहीं\nBring the long ladder',
    )
    for (const own of ['Lift stuck on 4, please hurry', 'Tap drips: 2 problems', '']) expect(raisedHi(own)).toBe(own)
  })
  it('knows a part in a size that is new to it, and leaves alone what it does not know', () => {
    expect(['LED bulb, 12 watt', 'Angle valve, three quarter inch', 'Ball valve', 'Sharma special mix'].map(itemHi)).toEqual(['LED बल्ब, 12 वॉट', 'एंगल वाल्व, पौन इंच', 'बॉल वाल्व', 'Sharma special mix'])
    expect(['pc', 'Litre', 'drum'].map(unitHi)).toEqual(['पीस', 'लीटर', 'drum'])
  })
})
