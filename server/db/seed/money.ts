import { buildBill, type InvoiceLine, type PaymentMethod } from '@shared/billing'
import { plural, rupees, type Paise } from '@shared/money'
import { addMonths, daysBetween, financialYear, fmtMonth } from '@shared/time'
import { groupBy, spread, standing, sumOf } from '../../modules/billing.books'
import { chargeBasis } from '../../modules/billing.monthly'
import type { Flat, Soc } from './people'
import { vendorId } from './plant'
import type { Row } from './save'
import { later, latest } from './tools'

type Payment = Row<'payments'> & { createdAt: Date }
interface Bill {
  id: string
  dueOn: string
  totalPaise: Paise
  applied: { paymentId: string; paidOn: string; amountPaise: Paise }[]
  row: Row<'invoices'> & { createdAt: Date }
}
/** Money that arrives: when, and which bills it is meant to clear. */
interface Coming {
  at: Date
  /** Clears everything up to this month, counted from the oldest. */
  upTo: number
  /** Pays something else than what is owed. */
  amount?: (owed: Paise) => Paise
  method?: PaymentMethod
}

/** Bills go out on the last afternoon of the month before, so that they are there on the first. */
const issuedAt = (soc: Soc, month: string): Date => soc.clock.at(daysBetween(soc.clock.today, `${month}-01`) - 1, '17:30')
/** The owner pays, wherever they live. For flats it still holds, the builder does. */
const payerOf = (flat: Flat) => flat.people.find((x) => x.relation === 'owner') ?? flat.people[0]

/** Every bill, payment and receipt of a society, worked out flat by flat in the order things happened. */
export function keepBooks(soc: Soc): void {
  const { p, clock, rows } = soc
  if (!p.bills.months) return
  const months = Array.from({ length: p.bills.months }, (_, i) => addMonths(clock.today.slice(0, 7), i + 1 - p.bills.months))
  const accounts = soc.office('accountant')
  const books = new Books(soc, months)
  const byFlat = books.issue()
  const plans = plan(soc, months)
  for (const flat of soc.flats) books.receive(flat, byFlat.get(flat.id)!, plans.get(flat.id) ?? [])
  books.claims(byFlat, p.bills.toCheck)
  books.close(byFlat)
  for (const month of months) {
    const sent = rows.invoices.filter((i) => i.societyId === soc.id && i.period === month)
    soc.audit(later(issuedAt(soc, month), 1), accounts, 'bill.issue', 'society', soc.id, `${accounts.name} issued ${plural(sent.length, 'bill')} for ${fmtMonth(month)}, ${rupees(sumOf(sent, (i) => i.totalPaise))} in all`, { month, bills: sent.length })
  }
}

/** The upkeep rate went up by five per cent three months ago, on the record. */
function changeRate(soc: Soc, months: string[]): (month: string) => Paise {
  const after = soc.p.bills.perSqft
  if (soc.p.code !== 'GUL') return () => after
  const from = months.at(-3)!
  const before = 200
  const at = later(issuedAt(soc, from), -26 * 24 * 60)
  const accounts = soc.office('accountant')
  soc.rows.rateChanges.push({ id: soc.newId('rat'), societyId: soc.id, effectiveOn: `${from}-01`, beforePaisePerSqft: before, afterPaisePerSqft: after, reason: 'Wages of the guards and the cleaning team went up. The last change was eighteen months ago.', createdBy: accounts.userId, createdAt: at })
  soc.audit(at, accounts, 'rates.change', 'society', soc.id, `${accounts.name} changed the upkeep rate from ${rupees(before)} to ${rupees(after)} a sq ft from ${fmtMonth(from)}`)
  return (month) => (month < from ? before : after)
}

/**
 * When each flat pays. Everybody has a habit that changes little from month to month, so the same few flats are always the
 * last. The shares in the profile decide how many pay in time.
 */
function plan(soc: Soc, months: string[]): Map<string, Coming[]> {
  const { d, p, clock } = soc
  const coming = new Map<string, Coming[]>(soc.flats.map((u) => [u.id, []]))
  const habit = new Map(soc.flats.map((u) => [u.id, u.people.length ? d.next() : 0.3]))
  const failing = p.code === 'PAL'
  for (const [k, month] of months.entries()) {
    const ago = months.length - 1 - k
    const [inMonth, byNext] = [p.bills.inMonth[ago]!, p.bills.byNext[ago - 1] ?? 0]
    const issued = issuedAt(soc, month)
    // The office compares this morning with a whole day last month. Where things go well, people are a day quicker this time.
    const head = ago === 0 && !failing ? 1.3 : 0
    const order = soc.flats.map((u) => [u, habit.get(u.id)! + d.between(-0.07, 0.07)] as const).sort((a, b) => a[1] - b[1])
    for (const [i, [flat]] of order.entries()) {
      const rank = (i + 0.5) / order.length
      const days = daysToPay(rank, inMonth, byNext, failing)
      if (days === null) continue
      const at = clock.atWork(later(issued, Math.max(0.6, days - head + d.between(-0.4, 0.4)) * 24 * 60), '08:10', '22:10')
      if (at > issued) coming.get(flat.id)!.push({ at, upTo: k })
    }
  }
  if (p.code === 'GUL') oddOnes(soc, coming, months)
  return coming
}

/**
 * Days between the bill and the money for the flat at this place in the queue. Most pay within eleven days. The slow ones
 * need a reminder, and one flat in each society never pays. Where things go badly, many do not.
 */
function daysToPay(rank: number, inMonth: number, byNext: number, failing: boolean): number | null {
  const stretch = (from: number, to: number, first: number, last: number) => first + ((rank - from) / (to - from)) * (last - first)
  if (rank < inMonth * 0.86) return stretch(0, inMonth * 0.86, 1, 11)
  if (rank < inMonth) return stretch(inMonth * 0.86, inMonth, 11, 27)
  if (rank < byNext) return stretch(inMonth, byNext, 33, 55)
  return failing || rank > 0.993 ? null : stretch(byNext, 0.993, 62, 95)
}

/** The people in the main society whose payments make a point: Meera, somebody a year ahead, somebody who paid half. */
function oddOnes(soc: Soc, coming: Map<string, Coming[]>, months: string[]) {
  const { clock, settings } = soc
  const paid = (k: number, days: number, time: string): Coming => ({ at: clock.at(daysBetween(clock.today, `${months[k]}-01`) + days, time), upTo: k, method: 'upi' })
  // One of Meera's bills was paid six days late. This month's is waiting for her.
  coming.set(soc.flat('B-904').id, [paid(0, 2, '09:15'), paid(1, 4, '21:05'), paid(2, settings.billing.dueDays + 6, '20:10'), paid(3, settings.billing.dueDays > 20 ? 12 : 6, '08:40'), paid(4, 1, '19:25')])
  // The third of these months is the one that two of them pay a year ahead with, so they must have paid it.
  const usual = soc.livedIn.filter((u) => u.label !== 'B-904' && (coming.get(u.id)?.length ?? 0) >= months.length - 1 && coming.get(u.id)!.some((x) => x.upTo === 2))
  const [ahead, alsoAhead, half, alsoHalf] = soc.d.some(usual, 4)
  for (const flat of [ahead, alsoAhead]) coming.get(flat!.id)!.find((x) => x.upTo === 2)!.amount = (owed) => Math.ceil((owed * 5) / 1000_00) * 1000_00
  for (const flat of [half, alsoHalf]) coming.get(flat!.id)!.find((x) => x.upTo >= months.length - 2)!.amount = (owed) => Math.round((owed * 0.6) / 500_00) * 500_00
}

class Books {
  private readonly receipts: { payment: Payment; at: Date }[] = []
  private readonly references = new Set<string>()
  private readonly pct: number

  constructor(
    private readonly soc: Soc,
    private readonly months: string[],
  ) {
    this.pct = soc.settings.billing.lateMonthlyPct
  }

  /** All bills, month after month and tower after tower, which is the order they are numbered in. */
  issue(): Map<string, Bill[]> {
    const { soc, months } = this
    const { rows, clock } = soc
    const { billing } = soc.settings
    const rateFor = changeRate(soc, months)
    const accounts = soc.office('accountant').userId
    const waiting = groupBy(rows.charges.filter((c) => c.societyId === soc.id).sort((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime()), (c) => c.unitId)
    const byFlat = new Map<string, Bill[]>(soc.flats.map((u) => [u.id, []]))
    const counts = new Map<string, number>()
    for (const month of months) {
      const createdAt = issuedAt(soc, month)
      const issuedOn = clock.day(clock.offset(createdAt))
      const dueOn = clock.day(daysBetween(clock.today, `${month}-01`) + billing.dueDays)
      const year = financialYear(issuedOn)
      for (const flat of soc.flats) {
        const added = (waiting.get(flat.id) ?? []).filter((c) => !c.invoiceId && c.createdAt! < createdAt)
        const lines: InvoiceLine[] = added.map((c) => ({ key: c.id, label: c.label, basis: chargeBasis({ source: c.source, createdAt: c.createdAt! }), amountPaise: c.amountPaise, taxable: c.taxable ?? true }))
        const n = (counts.get(year) ?? 0) + 1
        counts.set(year, n)
        const id = `inv_${soc.p.code.toLowerCase()}_${month}_${flat.label.toLowerCase()}`
        for (const c of added) c.invoiceId = id
        const row = { id, societyId: soc.id, unitId: flat.id, number: `${billing.prefix}/${year}/${String(n).padStart(5, '0')}`, period: month, title: fmtMonth(month), issuedOn, dueOn, billedTo: payerOf(flat)?.name ?? '', ...buildBill({ ...billing, fixedPaisePerSqft: rateFor(month) }, flat.area, lines), lateMonthlyPct: this.pct, createdBy: accounts, createdAt }
        rows.invoices.push(row)
        byFlat.get(flat.id)!.push({ id, dueOn, totalPaise: row.totalPaise, applied: [], row })
      }
    }
    for (const [year, value] of counts) rows.counters.push({ key: `${soc.id}:invoice:${year}`, value })
    return byFlat
  }

  /** Takes in one flat's money, in the order it came, and puts it on the oldest bills first as the app does. */
  receive(flat: Flat, bills: Bill[], coming: Coming[]) {
    const came: Payment[] = []
    for (const c of coming.sort((a, b) => a.at.getTime() - b.at.getTime())) {
      const payment = this.payment(flat, c)
      // The bank statement for this evening has not come yet, so nobody has seen this money.
      if (!payment) continue
      const owed = sumOf(bills.slice(0, c.upTo + 1), (b) => standing(b, payment.paidOn, this.pct).owedPaise)
      if (!owed) continue
      payment.amountPaise = c.amount?.(owed) ?? owed
      this.soc.rows.payments.push(payment)
      this.receipts.push({ payment, at: payment.decidedAt! })
      // Of two on one day, the one that the office saw first counts first.
      came.push(payment)
      came.sort((a, b) => (a.paidOn === b.paidOn ? a.decidedAt!.getTime() - b.decidedAt!.getTime() : a.paidOn < b.paidOn ? -1 : 1))
      for (const [i, { applied }] of spread(bills, came.map((p) => ({ paymentId: p.id, paidOn: p.paidOn, amountPaise: p.amountPaise })), this.pct).entries()) bills[i]!.applied = applied
    }
  }

  /** Who hands it over, how, and when the office found it in the bank. Null when that has not happened yet. */
  private payment(flat: Flat, c: Coming): Payment | null {
    const { soc } = this
    const { d, clock } = soc
    const accounts = soc.office('accountant')
    const owner = payerOf(flat)
    const method = c.method ?? (owner ? d.draw<PaymentMethod>([['upi', 72], ['bank', 13], ['cheque', 8], ['cash', 5], ['card', 2]]) : 'bank')
    const atDesk = method === 'cash' || method === 'cheque' || !owner
    const at = atDesk ? clock.atWork(c.at, '10:15', '17:20') : c.at
    const office = clock.timeOf(at) < 990 ? later(clock.at(clock.offset(at), Math.max(600, clock.timeOf(at))), d.int(12, 70)) : clock.at(clock.offset(at) + 1, d.int(605, 720))
    const decidedAt = atDesk ? at : office
    if (decidedAt > clock.now) return null
    const by = method === 'cash' && d.chance(0.5) ? soc.office('helpdesk') : accounts
    return {
      id: soc.newId('pay'), societyId: soc.id, unitId: flat.id, amountPaise: 0, method, reference: this.reference(method), status: 'confirmed', receiptNo: null, paidOn: clock.day(clock.offset(at)), paidBy: owner?.name ?? '', submittedBy: atDesk ? null : (owner?.userId ?? null), decidedBy: by.userId, decidedAt, note: owner ? '' : 'Paid by the builder for a flat that is not sold yet', createdAt: at,
    }
  }
  private reference(method: PaymentMethod): string {
    const { d } = this.soc
    for (;;) {
      const reference = { upi: () => d.digits(12), bank: () => `N${d.digits(15)}`, card: () => d.digits(6), cheque: () => `0${d.digits(5)}`, cash: () => '' }[method]()
      if (reference && this.references.has(reference)) continue
      this.references.add(reference)
      return reference
    }
  }

  /** What Accounts still has to look for in the bank, and what it did not find. */
  claims(byFlat: Map<string, Bill[]>, n: number) {
    const { soc, pct } = this
    const { clock, d, rows } = soc
    const accounts = soc.office('accountant')
    const owing = soc.livedIn.filter((u) => u.label !== 'B-904' && byFlat.get(u.id)!.some((b) => standing(b, clock.today, pct).owedPaise > 0))
    const times = [clock.awake(75), clock.awake(190), clock.last('21:20', 240)]
    const claim = (flat: Flat, at: Date, amountPaise: Paise): Payment => ({
      id: soc.newId('pay'), societyId: soc.id, unitId: flat.id, amountPaise, method: 'upi', reference: this.reference('upi'), status: 'submitted', receiptNo: null, paidOn: clock.day(clock.offset(at)), paidBy: payerOf(flat)!.name, submittedBy: payerOf(flat)!.userId, decidedBy: null, decidedAt: null, note: '', createdAt: at,
    })
    const chosen = d.some(owing, n + 1)
    for (const [i, flat] of chosen.slice(0, n).entries()) rows.payments.push(claim(flat, times[i]!, sumOf(byFlat.get(flat.id)!, (b) => standing(b, clock.day(clock.offset(times[i]!)), pct).owedPaise)))
    const unlucky = chosen[n]
    if (soc.p.code !== 'GUL' || !unlucky) return
    const at = clock.at(-6, '20:45')
    const lost = claim(unlucky, at, 5000_00)
    const note = 'This reference is not in our bank statement. Please check the number, or ask your bank.'
    rows.payments.push({ ...lost, status: 'rejected', decidedBy: accounts.userId, decidedAt: clock.at(-5, '10:50'), note })
    soc.audit(clock.at(-5, '10:50'), accounts, 'payment.reject', 'payment', lost.id, `${accounts.name} did not accept ${rupees(lost.amountPaise)} by UPI from ${unlucky.label}: ${note}`)
  }

  /** Numbers the receipts, writes down which money paid which bill, and brings every bill up to today. */
  close(byFlat: Map<string, Bill[]>) {
    const { soc, pct } = this
    const { rows, clock } = soc
    const { prefix } = soc.settings.billing
    const counts = new Map<string, number>()
    const paid = new Map<string, Payment>()
    for (const { payment } of this.receipts.sort((a, b) => a.at.getTime() - b.at.getTime())) {
      const year = financialYear(clock.day(clock.offset(payment.decidedAt!)))
      const n = (counts.get(year) ?? 0) + 1
      counts.set(year, n)
      payment.receiptNo = `${prefix}-R/${year}/${String(n).padStart(5, '0')}`
      paid.set(payment.id, payment)
    }
    for (const [year, value] of counts) rows.counters.push({ key: `${soc.id}:receipt:${year}`, value })
    for (const bill of [...byFlat.values()].flat()) {
      const { latePaise, paidPaise, owedPaise } = standing(bill, clock.today, pct)
      Object.assign(bill.row, { latePaise, paidPaise, status: owedPaise === 0 ? 'paid' : paidPaise > 0 ? 'part_paid' : 'due' })
      for (const a of bill.applied) rows.allocations.push({ id: soc.newId('alc'), paymentId: a.paymentId, invoiceId: bill.id, amountPaise: a.amountPaise, createdAt: latest(paid.get(a.paymentId)!.decidedAt!, bill.row.createdAt) })
    }
    const accounts = soc.office('accountant')
    const label = new Map(soc.flats.map((u) => [u.id, u.label]))
    for (const { payment } of this.receipts.slice(-14))
      soc.audit(payment.decidedAt!, soc.staff.find((w) => w.userId === payment.decidedBy) ?? accounts, payment.submittedBy ? 'payment.confirm' : 'payment.record', 'payment', payment.id, `${soc.staff.find((w) => w.userId === payment.decidedBy)!.name} ${payment.submittedBy ? 'confirmed' : 'recorded'} ${rupees(payment.amountPaise)} from ${label.get(payment.unitId)}, receipt ${payment.receiptNo}`)
  }
}

// ── Spending ─────────────────────────────────────────────────────────
type Category = Row<'expenses'>['category']
interface Cost {
  category: Category
  title: string
  /** Rupees in a usual month. */
  amount: number
  /** Day of the month it is booked on. 31 means the last day. */
  on: number
  vendor?: string
  /** Paid every so many months, starting with this one. */
  every?: [number, number]
}
const COSTS: Cost[] = [
  { category: 'staff', title: 'Salaries: office and maintenance', amount: 1_84_000, on: 31 }, { category: 'staff', title: 'Provident fund and insurance', amount: 26_400, on: 14 },
  { category: 'security', title: 'Salaries: guards', amount: 1_38_000, on: 31 }, { category: 'security', title: 'Stand-in guards and uniforms', amount: 12_500, on: 12, vendor: 'guards' },
  { category: 'housekeeping', title: 'Salaries: cleaning team', amount: 58_000, on: 31 }, { category: 'housekeeping', title: 'Cleaning material', amount: 9_800, on: 6, vendor: 'supplies' },
  { category: 'electricity', title: 'Electricity for shared areas', amount: 86_500, on: 9 }, { category: 'diesel', title: 'Diesel for the generators', amount: 21_500, on: 17 },
  { category: 'water', title: 'Water tankers', amount: 19_200, on: 25, vendor: 'tankers' }, { category: 'water', title: 'Municipal water bill', amount: 11_400, on: 10 },
  { category: 'amc', title: 'Lift contract, quarterly', amount: 1_22_500, on: 5, vendor: 'lifts', every: [3, 0] }, { category: 'amc', title: 'Sewage plant contract, quarterly', amount: 66_000, on: 7, vendor: 'water', every: [3, 1] }, { category: 'amc', title: 'Cameras and barriers, quarterly', amount: 18_000, on: 8, vendor: 'cameras', every: [3, 2] }, { category: 'amc', title: 'Pool care', amount: 7_000, on: 4, vendor: 'pool' },
  { category: 'garden', title: 'Plants, manure and tools', amount: 8_600, on: 11, vendor: 'plants' }, { category: 'garden', title: 'Extra hands for the lawn', amount: 6_000, on: 22 },
  { category: 'admin', title: 'Internet, phones and printing', amount: 6_900, on: 8 }, { category: 'admin', title: 'Accountant and audit fee', amount: 9_000, on: 18 },
  { category: 'other', title: 'Pest control', amount: 5_500, on: 13, vendor: 'pest' }, { category: 'other', title: 'Bank charges', amount: 1_150, on: 28 },
]
/** One for each month, the newest first. */
const REPAIRS: [title: string, amount: number, vendor?: string][] = [['Rewinding of water pump motor', 14_800], ['New sensors for lift D1', 22_400, 'lifts'], ['Waterproofing of the Tower B terrace', 48_000], ['Battery for generator 2', 11_900, 'power'], ['Basement drain cover and grating', 8_700], ['Repainting of the parking bays', 26_500]]
const EVENTS: [title: string, amount: number][] = [['Community breakfast', 9_400], ['Sports day prizes and snacks', 12_800], ['Music evening: stage and sound', 18_500], ['Health check camp', 6_200], ['Film night on the lawn', 7_600], ['Tree planting morning', 4_300]]

/** Where the money went. Every kind of cost in the main society, the big ones elsewhere. */
export function spend(soc: Soc): void {
  const { p, clock, d, rows } = soc
  if (!p.bills.months) return
  const main = p.code === 'GUL'
  const [accounts, admin] = [soc.office('accountant'), soc.office('admin')]
  // What the main society spends, scaled by how much each society collects.
  const size = main ? 1 : (soc.flats.reduce((sum, u) => sum + u.area, 0) * p.bills.perSqft) / (215_000 * 210)
  const thisMonth = clock.today.slice(0, 7)
  const add = (day: string, e: Pick<Row<'expenses'>, 'category' | 'title' | 'amountPaise'> & { vendor?: string }, over: Partial<Row<'expenses'>> = {}) => {
    const offset = daysBetween(clock.today, day)
    const createdAt = clock.at(offset, d.int(620, 1040))
    const at = createdAt > clock.now ? clock.last('09:50') : createdAt
    const decidedAt = later(at, d.int(40, 300))
    const isDecided = decidedAt <= clock.now
    const { vendor, ...what } = e
    // The newest bills are approved and still to be paid.
    const status = !isDecided ? 'pending' : offset < -5 ? 'paid' : 'approved'
    rows.expenses.push({ id: soc.newId('exp'), societyId: soc.id, ...what, vendorId: vendor ? vendorId(soc, vendor) : null, on: day, status, note: status === 'paid' ? `Paid by bank transfer, ref ${d.digits(12)}` : '', createdBy: accounts.userId, decidedBy: isDecided ? admin.userId : null, decidedAt: isDecided ? decidedAt : null, createdAt: at, ...over })
  }
  const rounded = (rupeeAmount: number) => Math.round((rupeeAmount * size) / 50) * 50_00
  for (let back = main ? 5 : 2; back >= 0; back--) {
    const month = addMonths(thisMonth, -back)
    const lastDay = Number(clock.day(daysBetween(clock.today, `${addMonths(month, 1)}-01`) - 1).slice(8))
    const on = (day: number) => `${month}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
    const book = (day: string, e: Parameters<typeof add>[1]) => day <= clock.today && add(day, e)
    for (const { every, on: day, amount, ...e } of main ? COSTS : COSTS.filter((c) => ['staff', 'security', 'electricity', 'diesel', 'water', 'housekeeping'].includes(c.category) && c.amount > 12_000)) {
      if (every && back % every[0] !== every[1]) continue
      // Salaries hardly move. Everything that is metered does.
      book(on(day), { ...e, vendor: main ? e.vendor : undefined, amountPaise: rounded(amount * (day === 31 ? 1 : d.between(0.88, 1.14))) })
    }
    if (!main) continue
    const [repair, cost, vendor] = REPAIRS[back]!
    book(on(16), { category: 'repairs', title: repair, amountPaise: cost * 100, vendor })
    book(on(3), { category: 'repairs', title: 'Small parts for the store', amountPaise: rounded(d.between(6_200, 9_900)) })
    const [event, price] = EVENTS[back]!
    book(on(21), { category: 'events', title: event, amountPaise: price * 100 })
  }
  if (!main) return
  // Waiting for Farah, and one she turned down.
  const anil = soc.worker('anil')
  const waiting = { status: 'pending' as const, note: '', createdBy: anil.userId, decidedBy: null, decidedAt: null }
  add(clock.day(-1), { category: 'repairs', title: 'Door motor for lift A2', amountPaise: 38_600_00, vendor: 'lifts' }, { ...waiting, note: 'The lift cannot run without it. The company asks for payment before it sends the part.', createdAt: clock.last('10:35', 20) })
  add(clock.day(-1), { category: 'other', title: 'Two nets for the badminton court', amountPaise: 3_200_00 }, { ...waiting, createdAt: clock.at(-1, '16:45') })
  add(clock.day(-18), { category: 'garden', title: 'Artificial grass for the entrance', amountPaise: 64_000_00 }, { status: 'rejected', note: 'Not approved: Real grass needs less money and stays cooler. Please ask for a quote for that.', createdBy: soc.worker('kavita').userId, decidedBy: admin.userId, decidedAt: clock.at(-17, '11:15'), createdAt: clock.at(-18, '15:20') })
}
