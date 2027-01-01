import { rupees, type Paise } from '@shared/money'
import type { Out } from '@/lib/api'
import { lateBasis, paidBy, readable, type Bill, type Invoice, type Payment } from './words'

type Account = Out['billing']['account']
const en = (s: string) => s

export interface LedgerRow {
  key: string
  on: string
  what: string
  sub: string
  /** Adds to what the flat owes. */
  billed: Paise
  /** Takes away from it. */
  paid: Paise
  /** What the flat owed once this was written. Below zero is money in advance. */
  balance: Paise
  /** Written down but not counted: a cancelled bill, a cheque that came back. */
  struck: boolean
  opens: { bill: string } | { payment: string }
}

/**
 * A flat's money in the order it happened, each line with what was owed after it. It is worked out backwards from what is owed today,
 * so it is right even when only the last two years are on the page. `details` are the bills that had a late charge: the server says
 * day by day how each came about, and each stretch gets its own line.
 */
export function ledgerOf(a: Account, details: readonly Invoice[]): { rows: LedgerRow[]; before: Paise } {
  const steps = new Map(details.map((d) => [d.id, d.late]))
  /** Only who it was when it was somebody else: the name of whoever gets the bills now stands above the book. */
  const of = (name: string | null) => name !== null && name !== a.billedTo
  const bill = (b: Bill): LedgerRow[] => {
    const void_ = b.status === 'void'
    const late = void_ ? [] : (steps.get(b.id) ?? []).filter((s) => s.amountPaise > 0)
    return [
      { key: b.id, on: b.issuedOn, what: `Bill for ${b.title}`, sub: [b.number, void_ && 'cancelled', of(b.billedTo) && `for ${b.billedTo}`].filter(Boolean).join(', '), billed: void_ ? 0 : b.totalPaise, paid: 0, balance: 0, struck: void_, opens: { bill: b.id } },
      ...late.map((s): LedgerRow => ({ key: `${b.id}-${s.from}`, on: s.to, what: `Late charge on ${b.title}`, sub: lateBasis(s.basis, en), billed: s.amountPaise, paid: 0, balance: 0, struck: false, opens: { bill: b.id } })),
    ]
  }
  const payment = (p: Payment): LedgerRow => ({
    key: p.id, on: p.paidOn, what: `Paid ${paidBy(p.method, en)}`,
    sub: [of(p.paidBy) && `By ${p.paidBy}`, p.receiptNo && `Receipt ${p.receiptNo}`, p.reference && readable(p.reference), p.reversed && p.note].filter(Boolean).join(', '),
    billed: 0, paid: p.status === 'confirmed' ? p.amountPaise : 0, balance: 0, struck: p.status !== 'confirmed', opens: { payment: p.id },
  })
  // Late charges still running all reach today. Side by side they bury the last real entry, so they share one line.
  const running = a.bills.filter((b) => b.outstandingPaise > 0 && b.status !== 'void').flatMap((b) => (steps.get(b.id) ?? []).filter((s) => s.to === a.today && s.amountPaise > 0).map((s) => ({ b, s })))
  const together = running.length > 1 ? new Set(running.map(({ b, s }) => `${b.id}-${s.from}`)) : new Set<string>()
  const sum: LedgerRow[] = together.size
    ? [{ key: 'running', on: a.today, what: `Late charge up to today, on ${running.length} bills`, sub: running.map(({ b, s }) => `${b.title.split(' ')[0]} ${rupees(s.amountPaise)}`).toReversed().join(', '), billed: running.reduce((n, { s }) => n + s.amountPaise, 0), paid: 0, balance: 0, struck: false, opens: { bill: running.at(-1)!.b.id } }]
    : []
  // When older entries were left out, the two lists stop at different days. The book starts where both are complete.
  const from = [a.moreBills && a.bills.at(-1)?.issuedOn, a.morePayments && a.payments.at(-1)?.paidOn].filter((d): d is string => Boolean(d)).sort().at(-1) ?? ''
  const rank = (r: LedgerRow) => ('payment' in r.opens ? 2 : r.key === r.opens.bill ? 0 : r.key === 'running' ? 3 : 1)
  const rows = [...a.bills.flatMap(bill).filter((r) => !together.has(r.key)), ...sum, ...a.payments.filter((p) => p.status === 'confirmed' || p.reversed).map(payment)].filter((r) => r.on >= from).sort((x, y) => x.on.localeCompare(y.on) || rank(x) - rank(y))
  let balance = a.outstandingPaise - a.advancePaise
  for (const r of rows.toReversed()) {
    r.balance = balance
    balance -= r.billed - r.paid
  }
  return { rows, before: balance }
}
