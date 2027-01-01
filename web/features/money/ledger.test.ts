import { describe, expect, it } from 'vitest'
import { ledgerOf } from './ledger'
import type { Bill, Invoice, Payment } from './words'

type Account = Parameters<typeof ledgerOf>[0]
const bill = (id: string, issuedOn: string, totalPaise: number, over: Partial<Bill> = {}): Bill => ({ id, unitId: 'u', unit: 'A-101', number: id, title: id, issuedOn, dueOn: issuedOn, totalPaise, status: 'paid', lateMonthlyPct: 1.5, month: issuedOn.slice(0, 7), latePaise: 0, lateOwedPaise: 0, paidPaise: 0, outstandingPaise: 0, daysLate: 0, billedTo: 'Meera', ...over })
const paid = (id: string, paidOn: string, amountPaise: number, over: Partial<Payment> = {}): Payment => ({ id, unitId: 'u', unit: 'A-101', amountPaise, method: 'upi', reference: '', status: 'confirmed', receiptNo: id, paidOn, paidBy: 'Meera', note: '', claimedBy: null, decidedBy: null, decidedAt: null, createdAt: new Date(0), photoId: null, methodLabel: 'UPI', reversed: false, ...over })
const account = (over: Partial<Account>): Account => ({ billedTo: 'Meera', bills: [], payments: [], moreBills: false, morePayments: false, outstandingPaise: 0, advancePaise: 0, ...over }) as Account

describe('a flat’s ledger', () => {
  it('ends on what is owed today and starts from nothing', () => {
    const { rows, before } = ledgerOf(account({ outstandingPaise: 5_000_00, bills: [bill('Dec', '2026-12-01', 5_000_00, { status: 'due' }), bill('Nov', '2026-11-01', 4_000_00)], payments: [paid('R1', '2026-11-05', 4_000_00)] }), [])
    expect(rows.map((r) => [r.key, r.balance])).toEqual([['Nov', 4_000_00], ['R1', 0], ['Dec', 5_000_00]])
    expect(before).toBe(0)
  })

  it('goes below zero for money in advance', () => {
    const { rows } = ledgerOf(account({ advancePaise: 1_000_00, bills: [bill('Nov', '2026-11-01', 4_000_00)], payments: [paid('R1', '2026-11-05', 5_000_00)] }), [])
    expect(rows.at(-1)!.balance).toBe(-1_000_00)
  })

  it('writes each stretch of late charge on its own day', () => {
    const late = [{ from: '2026-11-11', to: '2026-11-20', days: 10, onPaise: 4_000_00, amountPaise: 20_00, basis: '1.5% a month on ₹4,000 for 10 days' }]
    const { rows, before } = ledgerOf(account({ bills: [bill('Nov', '2026-11-01', 4_000_00, { latePaise: 20_00 })], payments: [paid('R1', '2026-11-20', 4_020_00)] }), [{ id: 'Nov', late } as unknown as Invoice])
    expect(rows.map((r) => [r.what, r.balance])).toEqual([['Bill for Nov', 4_000_00], ['Late charge on Nov', 4_020_00], ['Paid by UPI', 0]])
    expect(before).toBe(0)
  })

  it('puts late charges that are still running on one line', () => {
    const late = (amountPaise: number) => [{ from: '2026-11-11', to: '2026-12-31', days: 51, onPaise: 4_000_00, amountPaise, basis: '' }]
    const open = { status: 'due' as const, outstandingPaise: 4_100_00, latePaise: 100_00 }
    const { rows, before } = ledgerOf(account({ today: '2026-12-31', outstandingPaise: 8_160_00, bills: [bill('Nov 2026', '2026-11-01', 4_000_00, open), bill('Oct 2026', '2026-10-01', 4_000_00, open)] }), [{ id: 'Nov 2026', late: late(60_00) }, { id: 'Oct 2026', late: late(100_00) }] as unknown as Invoice[])
    expect(rows.map((r) => [r.what, r.billed, r.balance])).toEqual([['Bill for Oct 2026', 4_000_00, 4_000_00], ['Bill for Nov 2026', 4_000_00, 8_000_00], ['Late charge up to today, on 2 bills', 160_00, 8_160_00]])
    expect(rows.at(-1)!.sub).toBe('Oct ₹100, Nov ₹60')
    expect(before).toBe(0)
  })

  it('shows a cancelled bill and a returned cheque without counting them', () => {
    const { rows } = ledgerOf(account({ outstandingPaise: 4_000_00, bills: [bill('Nov', '2026-11-01', 4_000_00, { status: 'due' }), bill('Wrong', '2026-10-30', 9_000_00, { status: 'void' })], payments: [paid('R1', '2026-11-05', 4_000_00, { status: 'rejected', reversed: true, method: 'cheque', note: 'Account closed' })] }), [])
    expect(rows.map((r) => [r.key, r.struck, r.balance])).toEqual([['Wrong', true, 0], ['Nov', false, 4_000_00], ['R1', true, 4_000_00]])
  })

  it('brings a balance forward when older entries are left out', () => {
    const { rows, before } = ledgerOf(account({ outstandingPaise: 5_000_00, moreBills: true, bills: [bill('Dec', '2026-12-01', 3_000_00, { status: 'due' })], payments: [paid('R1', '2026-10-05', 1_000_00)] }), [])
    expect(rows.map((r) => r.key)).toEqual(['Dec'])
    expect(before).toBe(2_000_00)
  })
})
