import { describe, expect, it } from 'vitest'
import { placeHi } from '@shared/placeWords'
import { dialFor } from './dial'
import { nameHi, phraseHi, problemHi } from '@shared/upkeepWords'
import { forTowers, STARTERS } from './starters'

const hindi = /[\u0900-\u097f]/
const all = Object.values(STARTERS).flat()

describe('the ready lists', () => {
  it('are known in Hindi, every title and every line', () => {
    const missing = all.flatMap((s) => [s.title, ...s.checks.map((c) => c.label)]).filter((words) => !hindi.test(phraseHi(words)))
    expect(missing).toEqual([])
  })
  it('have a gauge for every number', () => {
    for (const c of all.flatMap((s) => s.checks)) if (c.kind === 'number') expect(dialFor(c), c.label).not.toBeNull()
  })
  it('would be taken by the server as they are', () => {
    for (const s of all) {
      expect(s.title.length).toBeLessThanOrEqual(80)
      expect(s.checks.length).toBeGreaterThan(0)
      for (const c of s.checks) expect((c.unit ?? '').length).toBeLessThanOrEqual(12)
    }
  })
})

describe('a round', () => {
  it('goes to the towers there are, in their order, and keeps its other lines', () => {
    const leak = STARTERS.round[0]!
    expect(forTowers(leak, ['C', 'A', 'B']).checks.map((c) => c.label)).toEqual(['Tower A, both risers', 'Tower B, both risers', 'Tower C, both risers', 'Terrace tanks and overflow pipes'])
    expect(forTowers(leak, [])).toEqual(leak)
    expect(forTowers(STARTERS.pump[0]!, ['A'])).toEqual(STARTERS.pump[0])
  })
})

describe('words for people who read Hindi', () => {
  it('leaves what it does not know as it was written', () => {
    expect(phraseHi('Belt tension by thumb')).toBe('Belt tension by thumb')
    expect(nameHi('Chiller 4')).toBe('Chiller 4')
  })
  it('keeps the number of a machine and the letter of a tower', () => {
    expect(nameHi('Water pump 2')).toBe('पानी का पंप 2')
    expect(nameHi('Lift A2')).toBe('लिफ्ट A2')
    expect(placeHi('Near Tower D')).toBe('टावर D के पास')
    expect(placeHi('Tower B terrace')).toBe('टावर B की छत')
    expect(placeHi('Behind the service gate')).toBe('सर्विस गेट के पीछे')
  })
  it('reads the sentences of the server', () => {
    expect(problemHi('Delivery pressure: 1.4 bar, should be 2 to 4 bar')).toBe('पंप का प्रेशर: 1.4 bar, होना चाहिए 2 से 4 bar')
    expect(problemHi('Diesel in the tank: 12 %, should be at least 40 %')).toBe('टंकी में डीज़ल: 12 %, होना चाहिए कम से कम 40 %')
    expect(problemHi('Blower running: not OK')).toBe('ब्लोअर चल रहा है: ठीक नहीं')
  })
})
