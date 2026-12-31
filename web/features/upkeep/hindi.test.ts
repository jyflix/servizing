import { describe, expect, it } from 'vitest'
import { placeHi } from '@/features/gate/placeWords'
import { compose } from '@server/db/seed/index'
import { itemHi, nameHi, phraseHi, unitHi } from './hindi'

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
  it('knows a part in a size that is new to it, and leaves alone what it does not know', () => {
    expect(['LED bulb, 12 watt', 'Angle valve, three quarter inch', 'Ball valve', 'Sharma special mix'].map(itemHi)).toEqual(['LED बल्ब, 12 वॉट', 'एंगल वाल्व, पौन इंच', 'बॉल वाल्व', 'Sharma special mix'])
    expect(['pc', 'Litre', 'drum'].map(unitHi)).toEqual(['पीस', 'लीटर', 'drum'])
  })
})
