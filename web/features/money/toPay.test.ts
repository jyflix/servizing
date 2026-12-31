import { describe, expect, it } from 'vitest'
import { toPayBy } from './toPay'

const bill = (id: string, dueOn: string, outstandingPaise: number, daysLate = 0) => ({ id, dueOn, outstandingPaise, daysLate })
const dec = bill('Dec', '2026-12-31', 6_050_00)
const jan = bill('Jan', '2027-01-31', 7_537_00)
const say = (parts: ReturnType<typeof toPayBy>) => parts.map((p) => [p.dueOn, p.paise, p.daysLate, p.bills])

describe('what is to pay, and by when', () => {
  it('keeps two bills apart when they have different last days, nearest first', () => {
    expect(say(toPayBy({ bills: [jan, dec], checkingPaise: 0, toPayPaise: 13_587_00 }))).toEqual([['2026-12-31', 6_050_00, 0, 1], ['2027-01-31', 7_537_00, 0, 1]])
  })

  it('puts everything that is late into one sum, by its oldest day', () => {
    const bills = [jan, bill('Nov', '2026-11-30', 5_100_00, 36), bill('Dec', '2026-12-31', 6_062_00, 5)]
    expect(say(toPayBy({ bills, checkingPaise: 0, toPayPaise: 18_699_00 }))).toEqual([['2026-11-30', 11_162_00, 36, 2], ['2027-01-31', 7_537_00, 0, 1]])
  })

  it('leaves out what the office is checking, so only the next bill remains', () => {
    expect(say(toPayBy({ bills: [jan, dec], checkingPaise: 6_050_00, toPayPaise: 7_537_00 }))).toEqual([['2027-01-31', 7_537_00, 0, 1]])
  })

  it('always adds up to the server’s own sum, which stops the interest on the day of a payment being checked', () => {
    const bills = [jan, bill('Dec', '2026-12-31', 6_074_00, 8)]
    // They paid ₹6,062 four days ago, when that was all of it. Another ₹12 of interest has run since, and will be taken back.
    expect(say(toPayBy({ bills, checkingPaise: 6_062_00, toPayPaise: 7_537_00 }))).toEqual([['2027-01-31', 7_537_00, 0, 1]])
  })

  it('is empty when nothing is left', () => {
    expect(toPayBy({ bills: [dec], checkingPaise: 6_050_00, toPayPaise: 0 })).toEqual([])
    expect(toPayBy({ bills: [], checkingPaise: 0, toPayPaise: 0 })).toEqual([])
  })
})
