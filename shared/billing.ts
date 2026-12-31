import { roundRupee, type Paise } from './money'
import { daysBetween } from './time'

/**
 * How a society bills. The four heads follow the usual builder-run maintenance agreement:
 * fixed upkeep, the agency's service charge on top of it, a capital reserve, and shared power and water at cost.
 */
export interface BillingRules {
  fixedPaisePerSqft: Paise
  /** Agency fee as a percentage of the fixed charge. */
  servicePct: number
  capitalPaisePerSqft: Paise
  /** Per flat, estimated and trued up. */
  commonPowerPaise: Paise
  waterPaise: Paise
  /** An agency always charges GST; a residents' association only above ₹7,500 a month. */
  gst: 'always' | 'above_7500' | 'none'
  issueDay: number
  dueDays: number
  /** Simple interest per month on what is overdue, charged by the day. */
  lateMonthlyPct: number
  prefix: string
  upiId: string
  payee: string
  /** True only for a merchant UPI ID from the bank. Payment apps can decline a personal ID that carries a merchant reference. */
  upiMerchant?: boolean
  /** For those who pay from their bank. The account carries the same name as the UPI ID. */
  bank?: BankAccount | null
}
export interface BankAccount {
  account: string
  ifsc: string
}
/** What a bank account number and a branch code look like in India. */
export const looksLikeAccount = (s: string): boolean => /^\d{9,18}$/.test(s)
export const looksLikeIfsc = (s: string): boolean => /^[A-Z]{4}0[A-Z0-9]{6}$/.test(s)

export interface InvoiceLine {
  key: string
  label: string
  /** How the amount was reached, for the resident to check: `1,240 sq ft × ₹2.10`. */
  basis: string
  amountPaise: Paise
  taxable: boolean
}

export const GST_PCT = 18
export const GST_EXEMPT_UP_TO: Paise = 7_500_00

export interface Bill {
  lines: InvoiceLine[]
  subtotalPaise: Paise
  gstPaise: Paise
  totalPaise: Paise
}

const perSqft = (paise: Paise) => `₹${(paise / 100).toFixed(2)}`

/** One flat's bill for one month. `extras` are one-off charges such as job materials or a hall booking. */
export function buildBill(rules: BillingRules, areaSqft: number, extras: InvoiceLine[] = []): Bill {
  const area = areaSqft.toLocaleString('en-IN')
  const fixed = roundRupee(rules.fixedPaisePerSqft * areaSqft)
  const lines: InvoiceLine[] = [
    { key: 'fixed', label: 'Upkeep of the society', basis: `${area} sq ft × ${perSqft(rules.fixedPaisePerSqft)}`, amountPaise: fixed, taxable: true },
    { key: 'service', label: 'Management fee', basis: `${rules.servicePct}% of upkeep`, amountPaise: roundRupee((fixed * rules.servicePct) / 100), taxable: true },
    { key: 'capital', label: 'Repairs reserve', basis: `${area} sq ft × ${perSqft(rules.capitalPaisePerSqft)}`, amountPaise: roundRupee(rules.capitalPaisePerSqft * areaSqft), taxable: true },
    { key: 'power', label: 'Shared electricity and diesel', basis: 'Your share, at cost', amountPaise: rules.commonPowerPaise, taxable: true },
    { key: 'water', label: 'Water', basis: 'Your share, at cost', amountPaise: rules.waterPaise, taxable: true },
    ...extras,
  ].filter((l) => l.amountPaise !== 0)
  return { lines, ...totals(lines, rules.gst) }
}

/** Adds up lines and applies GST by the society's rule. */
export function totals(lines: readonly InvoiceLine[], gst: BillingRules['gst']): Omit<Bill, 'lines'> {
  const subtotalPaise = lines.reduce((s, l) => s + l.amountPaise, 0)
  const taxable = lines.reduce((s, l) => s + (l.taxable ? l.amountPaise : 0), 0)
  const applies = gst === 'always' || (gst === 'above_7500' && taxable > GST_EXEMPT_UP_TO)
  const gstPaise = applies ? roundRupee((taxable * GST_PCT) / 100) : 0
  return { subtotalPaise, gstPaise, totalPaise: subtotalPaise + gstPaise }
}

/** Interest owed on `day` for a bill with `outstandingPaise` unpaid. A month is thirty days. */
export function lateInterest(outstandingPaise: Paise, dueOn: string, day: string, monthlyPct: number): Paise {
  const late = daysBetween(dueOn, day)
  if (late <= 0 || outstandingPaise <= 0) return 0
  return roundRupee((outstandingPaise * monthlyPct * late) / (100 * 30))
}

export interface Owed {
  id: string
  dueOn: string
  outstandingPaise: Paise
}

/** Spreads money over bills, oldest due first. Whatever is left over is the flat's advance. */
export function allocate(amountPaise: Paise, bills: readonly Owed[]): { applied: { invoiceId: string; amountPaise: Paise }[]; advancePaise: Paise } {
  let left = amountPaise
  const applied: { invoiceId: string; amountPaise: Paise }[] = []
  for (const bill of [...bills].sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : 0))) {
    if (left <= 0) break
    const use = Math.min(left, bill.outstandingPaise)
    if (use > 0) {
      applied.push({ invoiceId: bill.id, amountPaise: use })
      left -= use
    }
  }
  return { applied, advancePaise: left }
}

export const AGE_BUCKETS = ['Not yet due', '1 to 30 days', '31 to 60 days', '61 to 90 days', 'Over 90 days'] as const
export function ageBucket(dueOn: string, today: string): number {
  const late = daysBetween(dueOn, today)
  if (late <= 0) return 0
  if (late <= 30) return 1
  if (late <= 60) return 2
  return late <= 90 ? 3 : 4
}

/** Maintenance agreements cap yearly rises; anything steeper needs the committee's recorded consent. */
export const YEARLY_RISE_CAP_PCT = 8

/**
 * A UPI link any Indian payment app opens, with the amount filled in and the flat and bill number in the note.
 * The `@` in the ID stays as it is: some apps do not decode it.
 */
export function upiLink(rules: Pick<BillingRules, 'upiId' | 'payee' | 'upiMerchant'>, amountPaise: Paise, note: string, ref: string): string {
  const e = encodeURIComponent
  const parts = [`pa=${e(rules.upiId).replace('%40', '@')}`, `pn=${e(rules.payee)}`, `am=${(amountPaise / 100).toFixed(2)}`, 'cu=INR', `tn=${e(note.replace(/[^\w ./-]/g, '').slice(0, 50))}`]
  if (rules.upiMerchant) parts.push(`tr=${ref.replace(/[^a-zA-Z0-9]/g, '').slice(0, 35)}`)
  return `upi://pay?${parts.join('&')}`
}

export const expenseLabels = {
  staff: 'Staff salaries', security: 'Security', housekeeping: 'Housekeeping', electricity: 'Electricity', diesel: 'Diesel', water: 'Water', repairs: 'Repairs', amc: 'Service contracts', garden: 'Gardens', events: 'Events', admin: 'Office', other: 'Other',
} as const
export type ExpenseCategory = keyof typeof expenseLabels

export const paymentLabels = { upi: 'UPI', bank: 'Bank transfer', card: 'Card', cash: 'Cash', cheque: 'Cheque' } as const
export type PaymentMethod = keyof typeof paymentLabels
