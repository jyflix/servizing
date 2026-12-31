import { describe, expect, it } from 'vitest'
import { ageBucket, allocate, buildBill, lateInterest, totals, upiLink, type BillingRules } from './billing'

const rules: BillingRules = {
  fixedPaisePerSqft: 234, servicePct: 25, capitalPaisePerSqft: 53, commonPowerPaise: 471_00, waterPaise: 200_00,
  gst: 'none', issueDay: 1, dueDays: 10, lateMonthlyPct: 1.5, prefix: 'GUL', upiId: 'society@example', payee: 'Gulmohar Greens',
}

describe('monthly bill', () => {
  it('matches a published maintenance agreement: 2,340 + 585 + 531 + 671 = 4,127', () => {
    const bill = buildBill({ ...rules, capitalPaisePerSqft: 53.1 }, 1000)
    expect(bill.lines.map((l) => l.amountPaise / 100)).toEqual([2340, 585, 531, 471, 200])
    expect(bill.totalPaise).toBe(4127_00)
  })
  it('adds 18% GST when an agency bills', () => {
    const bill = buildBill({ ...rules, gst: 'always' }, 1000)
    expect(bill.gstPaise).toBe(Math.round((bill.subtotalPaise * 0.18) / 100) * 100)
    expect(bill.totalPaise).toBe(bill.subtotalPaise + bill.gstPaise)
  })
  it('exempts an association up to ₹7,500 and taxes the whole bill above it', () => {
    const line = (amountPaise: number) => [{ key: 'x', label: 'x', basis: '', amountPaise, taxable: true }]
    expect(totals(line(7_500_00), 'above_7500').gstPaise).toBe(0)
    expect(totals(line(7_600_00), 'above_7500').gstPaise).toBe(1_368_00)
  })
  it('keeps untaxed extras out of GST and drops empty heads', () => {
    const bill = buildBill({ ...rules, gst: 'always', waterPaise: 0 }, 1000, [{ key: 'part', label: 'Tap washer', basis: '', amountPaise: 80_00, taxable: false }])
    expect(bill.lines.some((l) => l.key === 'water')).toBe(false)
    expect(bill.gstPaise).toBe(Math.round(((bill.subtotalPaise - 80_00) * 0.18) / 100) * 100)
  })
})

describe('late interest', () => {
  it('is nothing until the day after the due date', () => {
    expect(lateInterest(5000_00, '2026-12-10', '2026-12-10', 1.5)).toBe(0)
  })
  it('is simple interest by the day', () => {
    expect(lateInterest(5000_00, '2026-12-10', '2027-01-09', 1.5)).toBe(75_00)
    expect(lateInterest(5000_00, '2026-12-10', '2026-12-25', 1.5)).toBe(38_00)
  })
  it('is nothing on a paid bill', () => {
    expect(lateInterest(0, '2026-01-10', '2026-12-25', 1.5)).toBe(0)
  })
})

describe('allocation', () => {
  const bills = [
    { id: 'nov', dueOn: '2026-11-11', outstandingPaise: 4000_00 },
    { id: 'oct', dueOn: '2026-10-11', outstandingPaise: 1000_00 },
  ]
  it('clears the oldest bill first', () => {
    expect(allocate(3000_00, bills)).toEqual({ applied: [{ invoiceId: 'oct', amountPaise: 1000_00 }, { invoiceId: 'nov', amountPaise: 2000_00 }], advancePaise: 0 })
  })
  it('keeps the rest as advance', () => {
    expect(allocate(6000_00, bills).advancePaise).toBe(1000_00)
    expect(allocate(500_00, []).advancePaise).toBe(500_00)
  })
})

describe('ageing and UPI', () => {
  it('sorts dues into buckets', () => {
    expect(ageBucket('2026-12-31', '2026-12-31')).toBe(0)
    expect(ageBucket('2026-12-30', '2026-12-31')).toBe(1)
    expect(ageBucket('2026-11-01', '2026-12-31')).toBe(2)
    expect(ageBucket('2026-08-01', '2026-12-31')).toBe(4)
  })
  it('builds a link payment apps accept', () => {
    const link = upiLink(rules, 4127_50, 'B-904 December', 'GUL/26-27/0012')
    expect(link).toMatch(/^upi:\/\/pay\?/)
    expect(link).toContain('am=4127.50')
    expect(link).toContain('tn=B-904%20December')
    expect(link).toContain('pa=society@example')
    expect(link).not.toContain('tr=')
    expect(upiLink({ ...rules, upiMerchant: true }, 4127_50, 'B-904 December', 'GUL/26-27/0012')).toContain('tr=GUL26270012')
  })
})
