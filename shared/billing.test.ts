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

describe('any rates, any flat, any money', () => {
  // A fixed sequence of dice, so a failure can be repeated.
  let seed = 3
  const dice = (n: number) => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
    return ((seed ^ (seed >>> 13)) >>> 0) % n
  }
  const sum = (list: readonly { amountPaise: number }[]) => list.reduce((n, x) => n + x.amountPaise, 0)

  it('makes a bill whose lines add up to its total, with tax on what is taxed, to the nearest rupee', () => {
    for (let k = 0; k < 3000; k++) {
      const gst = (['always', 'above_7500', 'none'] as const)[dice(3)]!
      const r = { ...rules, gst, fixedPaisePerSqft: dice(1200), servicePct: dice(500) / 10, capitalPaisePerSqft: dice(300), commonPowerPaise: dice(2000_00), waterPaise: dice(900_00) }
      const extras = Array.from({ length: dice(4) }, (_, i) => ({ key: `x${i}`, label: 'Tap washer', basis: '', amountPaise: 1 + dice(5000_00), taxable: dice(2) === 0 }))
      const area = dice(4000)
      const bill = buildBill(r, area, extras)
      const about = JSON.stringify([r, area, extras])
      for (const n of [bill.gstPaise, ...bill.lines.map((l) => l.amountPaise)]) expect(Number.isSafeInteger(n) && n >= 0, about).toBe(true)
      expect([sum(bill.lines), bill.subtotalPaise + bill.gstPaise], about).toEqual([bill.subtotalPaise, bill.totalPaise])
      const taxed = sum(bill.lines.filter((l) => l.taxable))
      const applies = gst === 'always' || (gst === 'above_7500' && taxed > 7500_00)
      expect(Math.abs(bill.gstPaise - (applies ? taxed * 0.18 : 0)), about).toBeLessThanOrEqual(50)
    }
  })
  it('puts every paisa on a bill or in the advance, and never on a bill while an older one is open', () => {
    for (let k = 0; k < 3000; k++) {
      const bills = Array.from({ length: dice(6) }, (_, i) => ({ id: `b${i}`, dueOn: `2026-${String(1 + dice(12)).padStart(2, '0')}-10`, outstandingPaise: dice(3) ? dice(9000_00) : 0 }))
      const money = dice(20000_00)
      const { applied, advancePaise } = allocate(money, bills)
      const about = JSON.stringify([bills, money])
      const left = (id: string) => bills.find((b) => b.id === id)!.outstandingPaise - sum(applied.filter((a) => a.invoiceId === id))
      expect(sum(applied) + advancePaise, about).toBe(money)
      expect(bills.every((b) => left(b.id) >= 0) && applied.every((a) => a.amountPaise > 0), about).toBe(true)
      if (advancePaise) expect(bills.every((b) => left(b.id) === 0), about).toBe(true)
      const newest = applied.map((a) => bills.find((b) => b.id === a.invoiceId)!.dueOn).sort().at(-1) ?? ''
      expect(bills.every((b) => b.dueOn >= newest || left(b.id) === 0), about).toBe(true)
    }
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
