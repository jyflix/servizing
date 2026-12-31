import { describe, expect, it } from 'vitest'
import { newestRate, rateAt, rateLine, riseOver, type RatesData } from './rates'

/** ₹2.00 since the beginning, ₹2.12 agreed from February and ₹2.15 from May. Today is in December. */
const rates = {
  perSqftPaise: 200, capPct: 10, next: { perSqftPaise: 212, effectiveOn: '2027-02-01', firstBill: 'February 2027' },
  history: [
    { effectiveOn: '2027-05-01', beforePaisePerSqft: 212, afterPaisePerSqft: 215 },
    { effectiveOn: '2027-02-01', beforePaisePerSqft: 200, afterPaisePerSqft: 212 },
  ],
} as unknown as RatesData

describe('rates that lie ahead', () => {
  it('knows the rate of every month, also after the second change', () => {
    expect(['2027-01-31', '2027-02-01', '2027-04-30', '2027-05-01', '2028-01-01'].map((d) => rateAt(rates, d))).toEqual([200, 212, 212, 215, 215])
    expect(newestRate(rates)).toBe(215)
    expect(newestRate({ ...rates, history: [] })).toBe(200)
  })
  it('draws the line up to the last change', () => {
    const { months, values } = rateLine(rates, '2026-12')
    expect(months.at(-1)).toBe('2027-05')
    expect(values.slice(-5)).toEqual([200, 212, 212, 212, 215])
  })
  it('measures a rise against the year before it starts', () => {
    expect(riseOver(rates, 215, '2027-05-01')).toEqual({ yearAgo: 200, pct: 7.5, needsConsent: false })
    expect(riseOver(rates, 221, '2027-05-01').needsConsent).toBe(true)
  })
})
