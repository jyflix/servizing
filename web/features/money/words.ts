import type { ExpenseCategory, InvoiceLine, PaymentMethod } from '@shared/billing'
import { rupees, rupeesShort, type Paise } from '@shared/money'
import { fmtAgo, fmtDate, fmtMonth } from '@shared/time'
import type { Out } from '@/lib/api'
import { useWords } from '@/lib/i18n'
import type { Tone } from '@/ui/Lamp'
import { lineName } from './lines'

export type MyBillsData = Out['billing']['myBills']
export type Bill = MyBillsData['bills'][number]
export type Payment = MyBillsData['payments'][number]
export type Invoice = Out['billing']['invoice']
export type Receipt = Out['billing']['receipt']
export type OfficePayment = Out['billing']['payments']['items'][number]
export type OfficeBill = Out['billing']['invoices']['items'][number]
export type Owing = Out['billing']['dues']['items'][number]
/** Whoever the bills go to. In an empty flat, whoever has left with one unpaid. */
export const whomToAsk = (u: Pick<Owing, 'billedTo' | 'phone' | 'left'>): { name: string; phone: string | null } | null => (u.billedTo ? { name: u.billedTo, phone: u.phone } : u.left)
export type Expense = Out['expenses']['list']['items'][number]
type Say = (en: string, hi: string) => string

const MONTHS_HI: Record<string, string> = {
  Jan: 'जनवरी', Feb: 'फ़रवरी', Mar: 'मार्च', Apr: 'अप्रैल', May: 'मई', Jun: 'जून', Jul: 'जुलाई', Aug: 'अगस्त', Sep: 'सितंबर', Oct: 'अक्टूबर', Nov: 'नवंबर', Dec: 'दिसंबर',
}
const DAYS_HI: Record<string, string> = { Sun: 'रवि', Mon: 'सोम', Tue: 'मंगल', Wed: 'बुध', Thu: 'गुरु', Fri: 'शुक्र', Sat: 'शनि' }
/** `10 Jan` and `January 2027` in Hindi. The day itself still comes from `shared/time`. */
const inHindi = (text: string) => text.replace(/\b(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\b/g, (d) => DAYS_HI[d]!).replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*/g, (_, m: string) => MONTHS_HI[m]!).replace(' to ', ' से ')

/** Dates and bill names in the reader's language. */
export function useDates() {
  const { lang } = useWords()
  const say = lang === 'hi' ? inHindi : (s: string) => s
  return {
    date: (at: Date | string, opts?: Parameters<typeof fmtDate>[1]) => say(fmtDate(at, opts)),
    month: (m: string) => say(fmtMonth(m)),
    /** `Jan 2027`, where there is no room for more. */
    monthShort: (m: string) => say(fmtMonth(m, false)),
    /** A bill by its month, or by its own name when it is a one-off. */
    bill: (b: { title: string }) => say(b.title),
    text: say,
  }
}

const methods: Record<PaymentMethod, { en: string; hi: string; by: string; byHi: string }> = {
  upi: { en: 'UPI', hi: 'UPI', by: 'by UPI', byHi: 'UPI से' },
  bank: { en: 'Bank transfer', hi: 'बैंक ट्रांसफ़र', by: 'by bank transfer', byHi: 'बैंक ट्रांसफ़र से' },
  card: { en: 'Card', hi: 'कार्ड', by: 'by card', byHi: 'कार्ड से' },
  cash: { en: 'Cash', hi: 'नकद', by: 'in cash', byHi: 'नकद' },
  cheque: { en: 'Cheque', hi: 'चेक', by: 'by cheque', byHi: 'चेक से' },
}
export const methodName = (m: PaymentMethod, t: Say): string => t(methods[m].en, methods[m].hi)
export const paidBy = (m: PaymentMethod, t: Say): string => t(methods[m].by, methods[m].byHi)

/** What a reference is called for each way of paying. */
const referenceNames: Record<PaymentMethod, [string, string]> = {
  upi: ['UPI reference', 'UPI रेफ़रेंस'], bank: ['Bank reference (UTR)', 'बैंक रेफ़रेंस (UTR)'], card: ['Approval code', 'अप्रूवल कोड'], cheque: ['Cheque number', 'चेक नंबर'], cash: ['Reference', 'रेफ़रेंस'],
}
export const referenceName = (m: PaymentMethod, t: Say): string => t(...referenceNames[m])
/** Twelve digits in fours, the way people read them out. Anything else is left alone. */
export const readable = (reference: string): string => (/^\d{12}$/.test(reference) ? reference.replace(/(\d{4})(?=\d)/g, '$1 ') : reference)

const linesHi: Record<string, string> = { fixed: 'सोसाइटी का रखरखाव', service: 'मैनेजमेंट फ़ीस', capital: 'मरम्मत फंड', power: 'साझा बिजली और डीज़ल', water: 'पानी' }
export const lineLabel = (l: Pick<InvoiceLine, 'key' | 'label'>, t: Say): string => (linesHi[l.key] ? t(l.label, linesHi[l.key]!) : lineName(l.label, t))
/** How an amount was reached, as somebody would say it: `1,450 sq ft at ₹3.20`. */
export const lineBasis = (basis: string, t: Say): string =>
  t(
    basis.replace(' × ', ' at '),
    inHindi(basis)
      .replace(/^([\d,]+) sq ft × (₹[\d.,]+)$/, '$1 वर्ग फुट, $2 की दर से')
      .replace(/^([\d.]+)% of upkeep$/, 'रखरखाव का $1%')
      .replace(/^([\d.]+)% of (₹[\d.,]+)$/, '$2 का $1%')
      .replace('Your share, at cost', 'आपका हिस्सा, असल खर्च पर')
      .replace(/^Work done on (.+)$/, '$1 को हुआ काम')
      .replace(/^Booked on (.+)$/, '$1 की बुकिंग')
      .replace(/^Added on (.+)$/, '$1 को जोड़ा गया'),
  )
/** The interest on a late bill, step by step: `1.5% a month on ₹5,801 for 12 days`. */
export const lateBasis = (basis: string, t: Say): string =>
  t(basis, basis.replace(/^([\d.]+)% a month on (₹[\d.,]+) for ([\d,]+) days?$/, '$2 पर $3 दिन, $1% महीना').replace('For paying after the due date', 'तारीख के बाद भुगतान करने पर'))

/** Where a bill stands, in the fewest words. */
export function billState(b: Pick<Bill, 'status' | 'daysLate' | 'dueOn' | 'paidPaise' | 'outstandingPaise'>, t: Say, date: (d: string) => string): { tone: Tone; words: string } {
  if (b.status === 'paid') return { tone: 'go', words: t('Paid', 'चुकता') }
  if (b.status === 'void') return { tone: 'off', words: t('Cancelled', 'रद्द') }
  if (b.daysLate > 0) return { tone: 'stop', words: t(`${b.daysLate} ${b.daysLate === 1 ? 'day' : 'days'} late`, `${b.daysLate} दिन की देरी`) }
  if (b.status === 'part_paid') return { tone: 'bay', words: t(`${rupees(b.outstandingPaise)} left`, `${rupees(b.outstandingPaise)} बाकी`) }
  return { tone: 'bay', words: t(`Due ${date(b.dueOn)}`, `${date(b.dueOn)} तक`) }
}

export function paymentState(p: Pick<Payment, 'status' | 'reversed' | 'method'>, t: Say): { tone: Tone; words: string; live?: boolean } {
  if (p.status === 'submitted') return { tone: 'bay', live: true, words: t('Being checked', 'जांच हो रही है') }
  if (p.status === 'confirmed') return { tone: 'go', words: t('Received', 'मिल गया') }
  if (!p.reversed) return { tone: 'stop', words: t('Not accepted', 'नहीं मिला') }
  return { tone: 'stop', words: p.method === 'cheque' ? t('Cheque came back', 'चेक वापस आया') : t('Taken back', 'वापस लिया गया') }
}

export const categoryHi: Record<ExpenseCategory, string> = {
  staff: 'कर्मचारियों का वेतन', security: 'सुरक्षा', housekeeping: 'साफ़-सफ़ाई', electricity: 'बिजली', diesel: 'डीज़ल', water: 'पानी', repairs: 'मरम्मत', amc: 'सर्विस कॉन्ट्रैक्ट', garden: 'बगीचा', events: 'कार्यक्रम', admin: 'ऑफिस', other: 'बाकी खर्च',
}

/** One line of a flat's book: a bill that was sent, or money that came in. */
export type Entry = { key: string; on: string } & ({ kind: 'bill'; bill: Bill } | { kind: 'payment'; payment: Payment })
/** Bills and payments as one book, newest first. On the same day the payment sits above the bill it answered. */
export function book(bills: readonly Bill[], payments: readonly Payment[]): Entry[] {
  return [
    ...payments.map((payment): Entry => ({ key: payment.id, on: payment.paidOn, kind: 'payment', payment })),
    ...bills.map((bill): Entry => ({ key: bill.id, on: bill.issuedOn, kind: 'bill', bill })),
  ].sort((a, b) => b.on.localeCompare(a.on) || (a.kind === b.kind ? 0 : a.kind === 'payment' ? -1 : 1))
}

/** `3 h ago`, `yesterday, 9:20 pm` or `on 28 Dec`, for the middle of a sentence. */
export const ago = (at: Date, now?: number): string => fmtAgo(at, now).replace(/^(\d+ [A-Z])/, 'on $1').replace(/^[A-Z]/, (c) => c.toLowerCase())
/** A round sum in a sentence, the way it is said: `₹4.5 lakh`. The short `₹4.5 L` is for axes and tiles. */
export const spoken = (paise: Paise, lang: 'en' | 'hi'): string =>
  rupeesShort(paise).replace(/ ?(Cr|L|K)$/, (_, unit: 'Cr' | 'L' | 'K') => ` ${{ Cr: ['crore', 'करोड़'], L: ['lakh', 'लाख'], K: ['thousand', 'हज़ार'] }[unit][lang === 'hi' ? 1 : 0]}`)
/** A flat number that stays in one piece at the end of a line: `B-` on one and `904` on the next is no flat at all. */
export const whole = (unit: string): string => unit.replace('-', '-\u2060')
export const firstName = (name: string | null | undefined): string => (name ?? '').trim().split(/\s+/)[0] ?? ''
/** A number that can be rung. Some roles see `98xxxxxx21`, which must never become a link. */
export const dialable = (phone: string | null | undefined): string | null => (phone && /^\d{10}$/.test(phone) ? phone : null)
/** `Lake Road, Jagatpura, Jaipur, Rajasthan 302017` */
export const addressOf = (s: { address: string; city: string; state: string; pincode: string }): string => [s.address, s.city, [s.state, s.pincode].filter(Boolean).join(' ')].filter(Boolean).join(', ')
