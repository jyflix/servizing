import { and, asc, desc, eq, gt, inArray, isNull, lt, max, or, sql } from 'drizzle-orm'
import { ageBucket, allocate, lateInterest } from '@shared/billing'
import { newId } from '@shared/ids'
import type { Paise } from '@shared/money'
import { addDays, daysBetween, financialYear, istDay } from '@shared/time'
import { nextNumber } from '../core/audit'
import type { Society } from '../core/context'
import { refuse } from '../core/trpc'
import { schema, type Db } from '../db/client'

const { allocations, invoices, payments, residents, societies, units } = schema

/**
 * How a flat's money is kept.
 *
 * - A bill's `totalPaise` is what was billed, GST included. It never changes once the bill is out.
 * - `latePaise` is interest for paying late, kept apart from the total. A bill still owes
 *   `totalPaise + latePaise - paidPaise`, and `paidPaise` is always the sum of its allocations.
 * - Money counts from the day it was paid, not the day we confirmed it, so nobody pays interest for our delay.
 * - The oldest money pays the oldest bill. Within a bill it pays the interest first, then the bill itself.
 * - Interest runs by the day on the part of the bill still unpaid, never on interest. Once a bill is paid it stops for good.
 * - Confirmed money that is on no bill is the flat's advance. It is worked out when asked for, never stored.
 */

export const OPEN_BILL = ['due', 'part_paid'] as const

export interface Money {
  paymentId: string
  paidOn: string
  amountPaise: Paise
}
interface Billed {
  id: string
  dueOn: string
  totalPaise: Paise
  /** The interest that applied when the bill went out, or a lower one the society has asked for while it was open. */
  lateMonthlyPct?: number | null
}
/** Days during which the unpaid part of a bill did not change, and the interest they cost. */
export interface Stretch {
  from: string
  to: string
  days: number
  onPaise: Paise
  amountPaise: Paise
}

export function groupBy<T>(list: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of list) {
    const k = key(item)
    const group = groups.get(k)
    if (group) group.push(item)
    else groups.set(k, [item])
  }
  return groups
}
export const sumOf = <T>(list: readonly T[], amount: (item: T) => number): number => list.reduce((total, item) => total + amount(item), 0)
export const chunks = <T>(list: readonly T[], size = 500): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size))

/** Where a bill stands at the end of `day`. `applied` must be in the order it was paid. */
export function standing(bill: Billed & { applied: readonly Omit<Money, 'paymentId'>[] }, day: string, currentPct: number) {
  // Nobody pays more for being late than they were told when the bill came. If the society has become kinder since, that counts.
  const monthlyPct = Math.min(bill.lateMonthlyPct ?? currentPct, currentPct)
  let unpaid = bill.totalPaise
  let latePaise = 0
  let lateOwedPaise = 0
  let since = bill.dueOn
  const stretches: Stretch[] = []
  /** How much of each payment went to interest, in the order of `applied`. */
  const toInterestPaise: Paise[] = []
  const runTo = (to: string) => {
    if (to <= since) return
    const amountPaise = lateInterest(unpaid, since, to, monthlyPct)
    if (amountPaise > 0) stretches.push({ from: addDays(since, 1), to, days: daysBetween(since, to), onPaise: unpaid, amountPaise })
    latePaise += amountPaise
    lateOwedPaise += amountPaise
    since = to
  }
  for (const a of bill.applied) {
    runTo(a.paidOn)
    const toInterest = Math.min(a.amountPaise, lateOwedPaise)
    lateOwedPaise -= toInterest
    unpaid -= a.amountPaise - toInterest
    toInterestPaise.push(toInterest)
  }
  runTo(day)
  return { monthlyPct, latePaise, lateOwedPaise, owedPaise: unpaid + lateOwedPaise, paidPaise: sumOf(bill.applied, (a) => a.amountPaise), stretches, toInterestPaise }
}

/** Which money pays which bill, worked out afresh. Bills come oldest due first and money oldest paid first. */
export function spread<B extends Billed>(bills: readonly B[], money: readonly Money[], monthlyPct: number): (Omit<B, 'applied'> & Billed & { applied: Money[] })[] {
  const out = bills.map((b) => ({ ...b, applied: [] as Money[] }))
  const byId = new Map(out.map((b) => [b.id, b]))
  for (const { paymentId, paidOn, amountPaise } of money) {
    const owed = out.map((b) => ({ id: b.id, dueOn: b.dueOn, outstandingPaise: standing(b, paidOn, monthlyPct).owedPaise }))
    for (const a of allocate(amountPaise, owed).applied) byId.get(a.invoiceId)!.applied.push({ paymentId, paidOn, amountPaise: a.amountPaise })
  }
  return out
}

// ── Taking turns ─────────────────────────────────────────────────────
/** For decisions about the whole society: its rates, a month's bills, a reference nobody else may use. Take it before any flat's lock. */
export async function lockSociety(tx: Db, societyId: string): Promise<Society> {
  const [society] = await tx.select().from(societies).where(eq(societies.id, societyId)).for('no key update')
  return society!
}
/** Everything that moves a flat's money takes this first, so two desks take turns. It does not hold up the gate or anyone reading. */
export async function lockFlats(tx: Db, societyId: string, unitIds?: readonly string[]): Promise<void> {
  await tx
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.societyId, societyId), unitIds ? inArray(units.id, [...unitIds]) : undefined))
    .orderBy(asc(units.id))
    .for('no key update')
}

/** `GUL/26-27/00042` for bills, `GUL-R/26-27/00042` for receipts. GST law allows a bill number sixteen characters, so the prefix keeps to four. */
export async function takeNumbers(tx: Db, society: Pick<Society, 'id' | 'settings'>, what: 'invoice' | 'receipt', today: string, count = 1): Promise<string[]> {
  const year = financialYear(today)
  const first = await nextNumber(tx, `${society.id}:${what}:${year}`, count)
  const prefix = society.settings.billing.prefix.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'INV'
  return Array.from({ length: count }, (_, i) => `${prefix}${what === 'receipt' ? '-R' : ''}/${year}/${String(first + i).padStart(5, '0')}`)
}

// ── Reading ──────────────────────────────────────────────────────────
export const selectBills = (db: Db) =>
  db
    .select({
      id: invoices.id, unitId: invoices.unitId, unit: units.label, number: invoices.number, title: invoices.title, period: invoices.period, issuedOn: invoices.issuedOn, dueOn: invoices.dueOn,
      totalPaise: invoices.totalPaise, latePaise: invoices.latePaise, paidPaise: invoices.paidPaise, status: invoices.status, lateMonthlyPct: invoices.lateMonthlyPct, billedTo: invoices.billedTo, createdAt: invoices.createdAt,
    })
    .from(invoices)
    .innerJoin(units, eq(units.id, invoices.unitId))
type BillRow = Awaited<ReturnType<typeof selectBills>>[number]

/** Adds the money on each bill, in the order it was paid. In parts, because a statement can only name so many bills. */
export async function withMoney<B extends { id: string }>(db: Db, bills: readonly B[]) {
  const found: { id: string; invoiceId: string; paymentId: string; paidOn: string; amountPaise: Paise }[] = []
  for (const part of chunks(bills, 10_000))
    found.push(
      ...(await db
        .select({ id: allocations.id, invoiceId: allocations.invoiceId, paymentId: allocations.paymentId, paidOn: payments.paidOn, amountPaise: allocations.amountPaise })
        .from(allocations)
        .innerJoin(payments, eq(payments.id, allocations.paymentId))
        .where(inArray(allocations.invoiceId, part.map((b) => b.id)))
        .orderBy(asc(payments.paidOn), sql`coalesce(${payments.decidedAt}, ${payments.createdAt})`, asc(payments.id))),
    )
  const byBill = groupBy(found, (a) => a.invoiceId)
  return bills.map((b) => ({ ...b, applied: byBill.get(b.id) ?? [] }))
}

/** Bills with something left to pay, oldest due first, and the earlier month first when two fall due together. */
export async function openBills(db: Db, societyId: string, unitIds?: readonly string[]) {
  const bills = await selectBills(db)
    .where(and(eq(invoices.societyId, societyId), inArray(invoices.status, OPEN_BILL), unitIds ? inArray(invoices.unitId, [...unitIds]) : undefined))
    .orderBy(asc(invoices.dueOn), asc(invoices.period), asc(invoices.number))
  return withMoney(db, bills)
}

/** A bill as every screen shows it, with interest up to today. A paid bill keeps the interest it had. */
export function asShown({ applied, period, createdAt: _createdAt, ...bill }: BillRow & { applied: readonly Money[] }, today: string, monthlyPct: number) {
  const open = bill.status === 'due' || bill.status === 'part_paid'
  const now = open ? standing({ ...bill, applied }, today, monthlyPct) : { ...bill, lateOwedPaise: 0, owedPaise: 0 }
  return {
    ...bill,
    billedTo: bill.billedTo || null,
    /** The month billed, `2026-12`; for a one-off bill, the month it went out. */
    month: (/^\d{4}-\d{2}/.test(period) ? period : bill.issuedOn).slice(0, 7),
    latePaise: now.latePaise,
    lateOwedPaise: now.lateOwedPaise,
    paidPaise: now.paidPaise,
    outstandingPaise: Math.max(0, now.owedPaise),
    daysLate: open ? Math.max(0, daysBetween(bill.dueOn, today)) : 0,
  }
}

/** How much of the bill itself is still to be paid, its interest left out. Whatever says "so much of the month's bills is paid" goes by this. */
export const unpaidPart = (b: { outstandingPaise: Paise; lateOwedPaise: Paise }): Paise => Math.max(0, b.outstandingPaise - b.lateOwedPaise)

/**
 * The bills of any number of societies that are overdue or partly paid, for sums across all of them, and those that were overdue on
 * `then` and have been paid since. The other open bills owe exactly what they say, so the database can add those up by itself.
 */
export async function billsInArrears(db: Db, societyIds: readonly string[], today: string, then: string) {
  // Looked up from the payments, so that only the last weeks are read and not every bill that was ever paid.
  const paidSince = db.select({ id: allocations.invoiceId }).from(allocations).innerJoin(payments, eq(payments.id, allocations.paymentId)).where(and(inArray(payments.societyId, [...societyIds]), eq(payments.status, 'confirmed'), gt(payments.paidOn, then)))
  const bills = await db
    .select({
      id: invoices.id, societyId: invoices.societyId, unitId: invoices.unitId, period: invoices.period, dueOn: invoices.dueOn, totalPaise: invoices.totalPaise, status: invoices.status, lateMonthlyPct: invoices.lateMonthlyPct,
      currentPct: sql<number>`(${societies.settings} #>> '{billing,lateMonthlyPct}')::float8`,
    })
    .from(invoices)
    .innerJoin(societies, eq(societies.id, invoices.societyId))
    .where(and(inArray(invoices.societyId, [...societyIds]), or(eq(invoices.status, 'part_paid'), and(eq(invoices.status, 'due'), lt(invoices.dueOn, today)), and(eq(invoices.status, 'paid'), lt(invoices.dueOn, then), inArray(invoices.id, paidSince)))))
  return withMoney(db, bills)
}

/** What each flat owes today, the longest overdue first. */
export async function flatsOwing(db: Db, society: Pick<Society, 'id' | 'settings'>, today: string, unitIds?: readonly string[]) {
  const bills = (await openBills(db, society.id, unitIds)).map((b) => asShown(b, today, society.settings.billing.lateMonthlyPct)).filter((b) => b.outstandingPaise > 0)
  return [...groupBy(bills, (b) => b.unitId).values()].map((mine) => {
    const oldest = mine[0]!
    return {
      unitId: oldest.unitId,
      unit: oldest.unit,
      bills: mine.length,
      outstandingPaise: sumOf(mine, (b) => b.outstandingPaise),
      overduePaise: sumOf(mine, (b) => (b.daysLate > 0 ? b.outstandingPaise : 0)),
      /** The part of the outstanding that is interest. */
      latePaise: sumOf(mine, (b) => b.lateOwedPaise),
      oldestDueOn: oldest.dueOn,
      daysLate: oldest.daysLate,
      bucket: ageBucket(oldest.dueOn, today),
    }
  })
}

/** Who each flat's bills go to: its owner, even one who has let it, or else whoever heads the home. */
export async function contacts(db: Db, societyId: string, unitIds?: readonly string[]) {
  if (unitIds && !unitIds.length) return new Map<string, { name: string; phone: string | null }>()
  const list = await db
    .selectDistinctOn([residents.unitId], { unitId: residents.unitId, name: residents.name, phone: residents.phone })
    .from(residents)
    .where(and(eq(residents.societyId, societyId), unitIds ? inArray(residents.unitId, [...unitIds]) : undefined, eq(residents.status, 'active'), eq(residents.child, false)))
    .orderBy(residents.unitId, desc(sql`${residents.relation} = 'owner'`), desc(residents.primary), asc(residents.createdAt), asc(residents.id))
  return new Map(list.map((r) => [r.unitId, r]))
}

/**
 * Whom to ask for a flat's money: whoever its bills go to, and whoever has moved out with a bill of their own unpaid. Of several who
 * have, the last one.
 */
export async function whoOwes(db: Db, societyId: string, unitIds: readonly string[]) {
  const here = await contacts(db, societyId, unitIds)
  const away = await db
    .selectDistinctOn([invoices.unitId], { unitId: invoices.unitId, name: residents.name, phone: residents.phone, leftOn: residents.movedOutOn })
    .from(invoices)
    .innerJoin(residents, and(eq(residents.unitId, invoices.unitId), eq(residents.name, invoices.billedTo), eq(residents.status, 'moved_out')))
    .where(and(eq(invoices.societyId, societyId), inArray(invoices.unitId, [...unitIds]), inArray(invoices.status, OPEN_BILL)))
    .orderBy(invoices.unitId, desc(invoices.issuedOn), desc(residents.movedOutOn), desc(residents.createdAt), asc(residents.id))
  const gone = new Map(away.map(({ unitId, ...who }) => [unitId, who]))
  return (unitId: string) => {
    const now = here.get(unitId)
    const left = gone.get(unitId)
    // Somebody who left and came back is not two people.
    return { billedTo: now?.name ?? null, phone: now?.phone ?? null, left: left && left.name !== now?.name ? left : null }
  }
}

/** Confirmed money on no bill, by flat. */
export async function advances(db: Db, societyId: string, unitIds?: readonly string[]): Promise<Map<string, Paise>> {
  const received = and(eq(payments.societyId, societyId), eq(payments.status, 'confirmed'), unitIds ? inArray(payments.unitId, [...unitIds]) : undefined)
  const paid = await db.select({ unitId: payments.unitId, paise: sql<number>`sum(${payments.amountPaise})::float8` }).from(payments).where(received).groupBy(payments.unitId)
  const used = await db
    .select({ unitId: payments.unitId, paise: sql<number>`sum(${allocations.amountPaise})::float8` })
    .from(allocations)
    .innerJoin(payments, eq(payments.id, allocations.paymentId))
    .where(received)
    .groupBy(payments.unitId)
  const usedBy = new Map(used.map((u) => [u.unitId, u.paise]))
  return new Map(paid.map((p) => [p.unitId, p.paise - (usedBy.get(p.unitId) ?? 0)]))
}

/** Confirmed money that is not locked into a fully paid bill, so it can be counted against open ones. Oldest paid first. */
export function looseMoney(db: Db, societyId: string, unitIds?: readonly string[]) {
  const locked = sql`coalesce(sum(${allocations.amountPaise}) filter (where ${invoices.status} = 'paid'), 0)`
  return db
    .select({ paymentId: payments.id, unitId: payments.unitId, paidOn: payments.paidOn, amountPaise: sql<number>`(${payments.amountPaise} - ${locked})::float8` })
    .from(payments)
    .leftJoin(allocations, eq(allocations.paymentId, payments.id))
    .leftJoin(invoices, eq(invoices.id, allocations.invoiceId))
    .where(and(eq(payments.societyId, societyId), eq(payments.status, 'confirmed'), unitIds ? inArray(payments.unitId, [...unitIds]) : undefined))
    .groupBy(payments.id)
    .having(sql`${payments.amountPaise} > ${locked}`)
    .orderBy(asc(payments.paidOn), sql`coalesce(${payments.decidedAt}, ${payments.createdAt})`, asc(payments.id))
}

// ── Writing ──────────────────────────────────────────────────────────
/**
 * Money can turn up after other money has paid a bill late: a transfer the office took a week to confirm, or what a cancelled
 * bill gave back. If it was paid first it counts first, so those bills are opened again. What they cost in interest for
 * our delay goes back to the flat.
 */
async function openOvertaken(tx: Db, societyId: string, unitIds?: readonly string[]): Promise<void> {
  const idle = await tx
    .select({ unitId: payments.unitId, paidOn: payments.paidOn })
    .from(payments)
    .leftJoin(allocations, eq(allocations.paymentId, payments.id))
    .where(and(eq(payments.societyId, societyId), eq(payments.status, 'confirmed'), unitIds ? inArray(payments.unitId, [...unitIds]) : undefined))
    .groupBy(payments.id)
    .having(sql`${payments.amountPaise} > coalesce(sum(${allocations.amountPaise}), 0)`)
  if (!idle.length) return
  const paidLate = await tx
    .select({ id: invoices.id, unitId: invoices.unitId, lastOn: max(payments.paidOn) })
    .from(invoices)
    .innerJoin(allocations, eq(allocations.invoiceId, invoices.id))
    .innerJoin(payments, eq(payments.id, allocations.paymentId))
    .where(and(eq(invoices.status, 'paid'), gt(invoices.latePaise, 0), inArray(invoices.unitId, idle.map((p) => p.unitId))))
    .groupBy(invoices.id)
  const overtaken = paidLate.filter((b) => idle.some((p) => p.unitId === b.unitId && p.paidOn < b.lastOn!)).map((b) => b.id)
  if (overtaken.length) await tx.update(invoices).set({ status: 'part_paid' }).where(inArray(invoices.id, overtaken))
}

/** Read once the flats are locked. The society may have lowered its interest while this call was waiting for them. */
async function interestNow(tx: Db, societyId: string): Promise<number> {
  const [society] = await tx.select({ settings: societies.settings }).from(societies).where(eq(societies.id, societyId))
  return society!.settings.billing.lateMonthlyPct
}

/**
 * Brings the open bills of these flats up to date with the money that has come in: who paid what, interest to today, and status.
 * It works from the facts each time, so it is right after a payment, a cancelled bill or a returned cheque alike, and running it
 * again changes nothing. Call it inside a transaction that holds the flats' locks.
 */
export async function settle(tx: Db, society: Pick<Society, 'id'>, now: Date, unitIds?: readonly string[]): Promise<void> {
  await openOvertaken(tx, society.id, unitIds)
  const today = istDay(now)
  const pct = await interestNow(tx, society.id)
  const open = await openBills(tx, society.id, unitIds)
  if (!open.length) return
  const money = groupBy(await looseMoney(tx, society.id, unitIds), (m) => m.unitId)

  const wrong: string[] = []
  const fresh: (typeof allocations.$inferInsert)[] = []
  const changed: Pick<BillRow, 'id' | 'paidPaise' | 'latePaise' | 'status'>[] = []
  for (const [unitId, before] of groupBy(open, (b) => b.unitId)) {
    const after = spread(before, money.get(unitId) ?? [], pct)
    for (const [i, bill] of after.entries()) {
      const was = before[i]!
      const planned = new Map(bill.applied.map((a) => [a.paymentId, a.amountPaise]))
      for (const a of was.applied) {
        if (planned.get(a.paymentId) === a.amountPaise) planned.delete(a.paymentId)
        else wrong.push(a.id)
      }
      for (const [paymentId, amountPaise] of planned) fresh.push({ id: newId('alc'), paymentId, invoiceId: bill.id, amountPaise, createdAt: now })
      const { latePaise, paidPaise, owedPaise } = standing(bill, today, pct)
      const status = owedPaise === 0 ? 'paid' : paidPaise > 0 ? 'part_paid' : 'due'
      if (paidPaise !== was.paidPaise || latePaise !== was.latePaise || status !== was.status) changed.push({ id: bill.id, paidPaise, latePaise, status })
    }
  }

  for (const part of chunks(wrong)) await tx.delete(allocations).where(inArray(allocations.id, part))
  for (const part of chunks(fresh)) await tx.insert(allocations).values(part)
  for (const part of chunks(changed)) {
    const rows = part.map((c) => sql`(${c.id}, ${c.paidPaise}::int, ${c.latePaise}::int, ${c.status})`)
    await tx.execute(sql`
      update invoices set paid_paise = v.paid, late_paise = v.late, status = v.status
      from (values ${sql.join(rows, sql`, `)}) as v(id, paid, late, status)
      where invoices.id = v.id`)
  }
}

const openIn = (societyId: string) => and(eq(invoices.societyId, societyId), inArray(invoices.status, OPEN_BILL))
const dearerThan = (pct: number) => or(isNull(invoices.lateMonthlyPct), gt(invoices.lateMonthlyPct, pct))

/**
 * Open bills that came with more interest than the society asks for now take on the lower one for good. Were it to go up again with
 * the society's, whoever paid what the app asked for in between would owe the difference. It is done as soon as a flat says that it
 * has paid, and every night for the others, so a slip in the settings can be put right the same day. Lock the flats first.
 */
export async function keepLowerInterest(tx: Db, societyId: string, unitIds: readonly string[]): Promise<void> {
  const pct = await interestNow(tx, societyId)
  await tx.update(invoices).set({ lateMonthlyPct: pct }).where(and(openIn(societyId), dearerThan(pct), inArray(invoices.unitId, [...unitIds])))
}

/** Settles every flat with an overdue bill: each night, and at once when a society lowers its interest. Call it inside a transaction. */
export async function settleLate(tx: Db, society: Pick<Society, 'id'>, now: Date, { overnight = false } = {}): Promise<void> {
  const dearer = overnight ? dearerThan(await interestNow(tx, society.id)) : undefined
  const found = await tx.selectDistinct({ unitId: invoices.unitId }).from(invoices).where(and(openIn(society.id), or(lt(invoices.dueOn, istDay(now)), dearer)))
  if (!found.length) return
  const unitIds = found.map((u) => u.unitId)
  await lockFlats(tx, society.id, unitIds)
  if (overnight) await keepLowerInterest(tx, society.id, unitIds)
  await settle(tx, society, now, unitIds)
}

/** A day money changed hands: not still to come, and not a slip of the year. */
export function checkPastDay(day: string, today: string): string {
  if (day > today) throw refuse('That date has not come yet.', 'वह तारीख अभी नहीं आई है।')
  if (daysBetween(day, today) > 366) throw refuse('That date is more than a year ago. Check the year.', 'वह तारीख एक साल से ज़्यादा पुरानी है। साल फिर से देखें।')
  return day
}
