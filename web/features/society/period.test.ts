import { describe, expect, it } from 'vitest'
import { buckets, customPeriod, daysWord, periodAt, periodName } from './period'

describe('the days of a report, in the language of the reader', () => {
  it('names a period', () => {
    const named = (lang: 'en' | 'hi') => [periodName(periodAt('week', '2026-12-30', '2026-12-31'), lang), periodName(periodAt('month', '2026-12-09', '2026-12-31'), lang), periodName(periodAt('quarter', '2026-12-09', '2027-01-05'), lang), periodName(customPeriod('2026-12-28', '2027-01-03'), lang)]
    expect(named('en')).toEqual(['28 to 31 Dec 2026', 'December 2026', 'October to December 2026', '28 Dec 2026 to 3 Jan 2027'])
    expect(named('hi')).toEqual(['28 से 31 दिसंबर 2026', 'दिसंबर 2026', 'अक्टूबर से दिसंबर 2026', '28 दिसंबर 2026 से 3 जनवरी 2027'])
  })
  it('names the marks of a chart, by day and by week', () => {
    expect(buckets('2026-12-28', '2026-12-29', 'hi').map((b) => [b.label, b.full])).toEqual([['सोम', 'सोम, 28 दिसंबर'], ['मंगल', 'मंगल, 29 दिसंबर']])
    expect(buckets('2026-12-28', '2026-12-29', 'en').map((b) => [b.label, b.full])).toEqual([['Mon', 'Mon, 28 Dec'], ['Tue', 'Tue, 29 Dec']])
    const weeks = buckets('2026-10-01', '2026-12-31', 'hi')
    expect(weeks.map((b) => b.label).slice(0, 2)).toEqual(['1 अक्टूबर', '5 अक्टूबर'])
    // No letter of the other language in any of them.
    expect([...weeks.map((b) => b.label + b.full), daysWord('2026-05-01', '2026-06-30', 'hi')].join()).not.toMatch(/[a-z]/i)
  })
})
