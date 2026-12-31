import { PGlite } from '@electric-sql/pglite'
import { is } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildBill } from '@shared/billing'
import { PERSONAS } from '@shared/personas'
import { deadlines, heldAfterResume } from '@shared/sla'
import { addMonths, atTime, daysBetween, financialYear, istDay, MINUTE } from '@shared/time'
import { TICKET_FLOW, type TicketAction, type TicketStatus } from '@shared/tickets'
import { groupBy, spread, standing } from '../../modules/billing.books'
import { lateLevel } from '../../modules/tickets.jobs'
import { schema } from '../client'
import { compose } from './index'
import type { Row, Rows } from './save'

/** Whoever opens the demo does so at a moment of their own, and half of it is told backwards from there. These are the awkward ones. */
const MOMENTS = [
  ['just after midnight, on the last day of the year', '2026-12-31', '00:02'],
  ['at five in the morning', '2026-12-16', '05:00'],
  ['at noon', '2026-12-15', '12:00'],
  ['five minutes before midnight, on the last day of a month', '2027-01-31', '23:55'],
  ['on the first day of a month', '2027-02-01', '09:40'],
  ['on 1 April, when the financial year begins', '2027-04-01', '10:10'],
  ['on 29 February', '2028-02-29', '18:20'],
] as const

type Any = Record<string, unknown>
const tables = Object.entries(schema).filter((e): e is [keyof Rows, never] => is(e[1], PgTable))
const listOf = (rows: Rows, key: string) => ((rows as Record<string, Any[] | undefined>)[key] ?? [])
/** A few are enough to see what is wrong. */
const few = (problems: string[]) => problems.slice(0, 12)

const shown = (value: unknown) => (value instanceof Date ? value.toISOString() : String(value))

/** Rows that point at nothing, or at something in another society. */
function lost(rows: Rows): string[] {
  const found: string[] = []
  const keyOf = new Map<PgTable, string>(tables.map(([key, table]) => [table, key]))
  const index = new Map<string, Map<unknown, Any>>()
  const by = (key: string, column: string) => {
    const at = `${key}.${column}`
    let map = index.get(at)
    if (!map) index.set(at, (map = new Map(listOf(rows, key).map((r) => [r[column], r]))))
    return map
  }
  for (const [key, table] of tables)
    for (const fk of getTableConfig(table).foreignKeys) {
      const { columns, foreignColumns, foreignTable } = fk.reference()
      const [from, to] = [columns[0]!.name, foreignColumns[0]!.name]
      const target = by(keyOf.get(foreignTable)!, to)
      for (const row of listOf(rows, key)) {
        const value = row[from]
        if (value === null || value === undefined) continue
        const other = target.get(value)
        if (!other) found.push(`${key} ${row.id}: ${from} ${value} is nowhere`)
        else if (row.societyId && other.societyId && row.societyId !== other.societyId) found.push(`${key} ${row.id}: ${from} ${value} is in another society`)
      }
    }
  return few(found)
}

/** What can lie ahead. Everything else has happened already. */
const AHEAD = new Set([
  'tickets.slotFrom', 'tickets.slotTo', 'tickets.respondBy', 'tickets.resolveBy', 'sessions.expiresAt', 'passes.validFrom', 'passes.validTo', 'bookings.startsAt', 'bookings.endsAt', 'notices.startsAt', 'notices.expiresAt', 'polls.closesAt',
  'invoices.dueOn', 'workOrders.dueOn', 'upkeepPlans.nextOn', 'compliances.expiresOn', 'vendors.contractFrom', 'vendors.contractTo', 'assets.warrantyTill', 'roster.day', 'leaves.fromDay', 'leaves.toDay', 'permits.fromDay', 'permits.toDay', 'handovers.possessionOn', 'attendance.day',
])
function fromTheFuture(rows: Rows, now: Date): string[] {
  const today = istDay(now)
  const found: string[] = []
  for (const [key] of tables)
    for (const row of listOf(rows, key))
      for (const [column, value] of Object.entries(row)) {
        if (AHEAD.has(`${key}.${column}`)) continue
        const isAhead = value instanceof Date ? value > now : typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && value > today
        if (isAhead) found.push(`${key} ${row.id}: ${column} is ${value instanceof Date ? value.toISOString() : value}`)
      }
  return few(found)
}

/** What comes after what, in one row. */
const IN_ORDER: Partial<Record<keyof Rows, string[]>> = {
  visits: ['askedAt', 'decidedAt', 'enteredAt', 'leftAt'], parcels: ['receivedAt', 'collectedAt'], helperLogs: ['inAt', 'outAt'], attendance: ['inAt', 'outAt'], patrols: ['startedAt', 'endedAt'], logEntries: ['createdAt', 'ackAt'], permits: ['createdAt', 'decidedAt'], incidents: ['createdAt', 'closedAt'],
  sosAlerts: ['createdAt', 'ackAt', 'endedAt'], workOrders: ['createdAt', 'startedAt', 'doneAt'], payments: ['createdAt', 'decidedAt'], expenses: ['createdAt', 'decidedAt'], leaves: ['createdAt', 'decidedAt'], bookings: ['createdAt', 'startsAt', 'endsAt'], passes: ['createdAt', 'validTo'], notices: ['createdAt', 'expiresAt'],
  noticeReads: ['readAt', 'ackAt'], notifications: ['createdAt', 'readAt'], pulses: ['createdAt', 'followedUpAt'], sessions: ['createdAt', 'lastSeenAt', 'expiresAt'], tickets: ['createdAt', 'startedAt', 'resolvedAt', 'closedAt', 'updatedAt'], polls: ['createdAt', 'closesAt'], users: ['createdAt', 'lastSeenAt'],
}
function outOfOrder(rows: Rows): string[] {
  const found: string[] = []
  for (const [key, columns] of Object.entries(IN_ORDER))
    for (const row of listOf(rows, key)) {
      const set = columns.filter((c) => row[c])
      for (let i = 1; i < set.length; i++) if ((row[set[i - 1]!] as Date) > (row[set[i]!] as Date)) found.push(`${key} ${row.id}: ${set[i]} ${(row[set[i]!] as Date).toISOString()} is before ${set[i - 1]} ${(row[set[i - 1]!] as Date).toISOString()}`)
    }
  return few(found)
}

// ── Complaints ───────────────────────────────────────────────────────
const STEP: Partial<Record<Row<'ticketEvents'>['kind'], TicketAction>> = { assigned: 'assign', accepted: 'accept', declined: 'decline', on_the_way: 'travel', started: 'start', held: 'hold', resumed: 'resume', resolved: 'resolve', closed: 'close', reopened: 'reopen', cancelled: 'cancel' }

/** Plays every complaint again from its history, with the app's own rules, and compares where it ends with what is in its row. */
function untrue(rows: Rows, now: Date): string[] {
  const found: string[] = []
  const events = groupBy(rows.ticketEvents, (e) => e.ticketId)
  const settings = new Map(rows.societies.map((s) => [s.id, s.settings]))
  for (const [societyId, mine] of groupBy(rows.tickets, (t) => t.societyId)) {
    const inTurn = mine.toSorted((a, b) => a.number - b.number)
    inTurn.forEach((t, i) => {
      if (t.number !== i + 1) found.push(`${t.id} should be number ${i + 1}`)
      if (i && t.createdAt! < inTurn[i - 1]!.createdAt!) found.push(`${t.id} was raised before ${inTurn[i - 1]!.id}`)
    })
    const counter = rows.counters.find((c) => c.key === `${societyId}:ticket`)?.value
    if (counter !== mine.length) found.push(`${societyId} counts ${counter} complaints and has ${mine.length}`)
  }
  for (const t of rows.tickets) {
    const say = (what: string) => found.push(`${t.id} (${t.status}): ${what}`)
    const [first, ...rest] = events.get(t.id) ?? []
    if (first?.kind !== 'created' || first.createdAt!.getTime() !== t.createdAt!.getTime()) {
      say('does not begin with its own beginning')
      continue
    }
    const promise = (from: Date) => {
      const due = deadlines(from, t.category, t.priority!, settings.get(t.societyId))
      return { respondBy: due.respondBy, resolveBy: t.slotTo && t.slotTo > due.resolveBy ? t.slotTo : due.resolveBy }
    }
    let status: TicketStatus = 'new'
    const own = { clockFrom: t.createdAt!, ...promise(t.createdAt!), respondedAt: null as Date | null, startedAt: null as Date | null, heldAt: null as Date | null, heldMs: 0, resolvedAt: null as Date | null, closedAt: null as Date | null, visits: 0, reopens: 0, escalation: 0, assigneeId: null as string | null }
    const level = (at: Date) => lateLevel({ ...own, priority: t.priority!, status }, at)
    let before = first.createdAt!
    for (const e of rest) {
      const at = e.createdAt!
      if (at < before) say(`${e.kind} comes before what it follows`)
      // The app looks once a minute, so nobody is told sooner, or much later.
      if (e.kind !== 'escalated' && level(new Date(at.getTime() - 2 * MINUTE)) > own.escalation) say(`ran late to level ${level(at)} before ${e.kind} at ${at.toISOString()}, and nobody was told`)
      before = at
      if (e.kind === 'escalated') {
        const to = (e.data as { level: number }).level
        if (to !== own.escalation + 1) say(`went from level ${own.escalation} to ${to}`)
        if (level(at) < to) say(`was called late (${to}) at ${at.toISOString()}, when it was at ${level(at)}`)
        own.escalation = to
      }
      const action = STEP[e.kind]
      if (!action) continue
      const { from, to } = TICKET_FLOW[action]
      if (!from.includes(status)) say(`${e.kind} cannot follow ${status}`)
      if (own.heldAt) Object.assign(own, { heldMs: heldAfterResume({ priority: t.priority!, resolveBy: own.resolveBy, heldMs: own.heldMs, heldAt: own.heldAt }, at), heldAt: null })
      if (['accept', 'travel', 'start', 'hold'].includes(action)) own.respondedAt ??= at
      if (action === 'assign') own.assigneeId = (e.data as { toUserId: string }).toUserId
      if (action === 'start' || (action === 'resume' && !own.startedAt)) own.visits++
      if (action === 'start' || action === 'resume') own.startedAt ??= at
      if (action === 'hold') own.heldAt = at
      if (action === 'resolve') own.resolvedAt = at
      if (action === 'close') own.closedAt = at
      if (action === 'reopen') Object.assign(own, { clockFrom: at, ...promise(at), respondedAt: null, startedAt: null, heldMs: 0, resolvedAt: null, closedAt: null, reopens: own.reopens + 1, escalation: 0, assigneeId: null })
      status = to
    }
    if (status !== t.status) say(`its history ends in ${status}`)
    if (level(now) > own.escalation) say(`is at level ${level(now)}, and only ${own.escalation} was told`)
    const { clockFrom: _, ...ends } = own
    for (const [key, value] of Object.entries(ends)) {
      const kept = (t as Any)[key] ?? null
      // Closed with the resident's code, it is fixed first and closed a millisecond later.
      const same = kept instanceof Date && value instanceof Date ? Math.abs(kept.getTime() - value.getTime()) <= 1 : kept === value
      if (!same) say(`${key} is ${shown(kept)}, and by its history ${shown(value)}`)
    }
  }
  return few(found)
}

// ── Books ────────────────────────────────────────────────────────────
/** Works every account out again with the app's own functions. */
function unbalanced(rows: Rows, now: Date): string[] {
  const found: string[] = []
  const today = istDay(now)
  const bills = groupBy(rows.invoices, (b) => b.unitId)
  const received = groupBy(rows.payments.filter((p) => p.status === 'confirmed'), (p) => p.unitId)
  const onBill = groupBy(rows.allocations, (a) => a.invoiceId)
  const payment = new Map(rows.payments.map((p) => [p.id, p]))
  const charges = new Map(rows.charges.map((c) => [c.id, c]))
  for (const soc of rows.societies) {
    const { billing } = soc.settings
    for (const flat of rows.units.filter((u) => u.societyId === soc.id)) {
      const mine = (bills.get(flat.id) ?? []).toSorted((a, b) => (a.dueOn + a.period < b.dueOn + b.period ? -1 : 1))
      const money = (received.get(flat.id) ?? []).toSorted((a, b) => (a.paidOn === b.paidOn ? a.decidedAt!.getTime() - b.decidedAt!.getTime() : a.paidOn < b.paidOn ? -1 : 1)).map((p) => ({ paymentId: p.id, paidOn: p.paidOn, amountPaise: p.amountPaise }))
      const used = new Map<string, number>()
      const again = new Map(spread(mine.map((b) => ({ ...b, totalPaise: b.totalPaise })), money, billing.lateMonthlyPct).map((b) => [b.id, b.applied]))
      let owed = 0
      for (const b of mine) {
        const say = (what: string) => found.push(`${b.number} (${flat.label}): ${what}`)
        const extra = b.lines.filter((l) => charges.has(l.key))
        for (const l of extra) if (charges.get(l.key)!.invoiceId !== b.id || charges.get(l.key)!.amountPaise !== l.amountPaise || charges.get(l.key)!.unitId !== flat.id) say(`has a line for ${l.key}, which is not on it`)
        const rate = rows.rateChanges.filter((r) => r.societyId === soc.id && r.effectiveOn > `${b.period}-01`).at(0)?.beforePaisePerSqft ?? billing.fixedPaisePerSqft
        const fresh = buildBill({ ...billing, fixedPaisePerSqft: rate }, flat.areaSqft!, extra)
        if (fresh.totalPaise !== b.totalPaise || fresh.gstPaise !== b.gstPaise || fresh.subtotalPaise !== b.subtotalPaise || JSON.stringify(fresh.lines) !== JSON.stringify(b.lines)) say(`says ₹${b.totalPaise / 100}, and the app makes it ₹${fresh.totalPaise / 100}`)
        const applied = (onBill.get(b.id) ?? []).map((a) => ({ paymentId: a.paymentId, paidOn: payment.get(a.paymentId)!.paidOn, amountPaise: a.amountPaise }))
        for (const a of applied) used.set(a.paymentId, (used.get(a.paymentId) ?? 0) + a.amountPaise)
        const now_ = standing({ ...b, applied }, today, billing.lateMonthlyPct)
        const status = now_.owedPaise === 0 ? 'paid' : now_.paidPaise > 0 ? 'part_paid' : 'due'
        if (now_.latePaise !== b.latePaise || now_.paidPaise !== b.paidPaise || status !== b.status) say(`is ${b.status}, paid ${b.paidPaise}, interest ${b.latePaise}; the app finds ${status}, ${now_.paidPaise}, ${now_.latePaise}`)
        if (JSON.stringify(again.get(b.id)) !== JSON.stringify(applied)) say(`the app would put other money on it: ${JSON.stringify(again.get(b.id))} for ${JSON.stringify(applied)}`)
        owed += now_.owedPaise
      }
      let idle = 0
      for (const m of money) {
        const left = m.amountPaise - (used.get(m.paymentId) ?? 0)
        if (left < 0) found.push(`${m.paymentId} paid out ₹${-left / 100} more than it was`)
        idle += left
      }
      if (idle > 0 && owed > 0) found.push(`${flat.label} of ${soc.code} owes ₹${owed / 100} with ₹${idle / 100} in hand`)
    }
    for (const c of rows.charges) if (c.societyId === soc.id && c.invoiceId && !rows.invoices.find((b) => b.id === c.invoiceId)?.lines.some((l) => l.key === c.id)) found.push(`${c.id} is on ${c.invoiceId}, which does not say so`)
    // Numbers without a gap, in the order things happened, and a counter that knows the last one.
    const series = [
      ['invoice', '', rows.invoices.filter((b) => b.societyId === soc.id).map((b) => ({ number: b.number, day: b.issuedOn, at: b.createdAt! }))],
      ['receipt', '-R', rows.payments.filter((p) => p.societyId === soc.id && p.receiptNo).map((p) => ({ number: p.receiptNo!, day: istDay(p.decidedAt!), at: p.decidedAt! }))],
    ] as const
    for (const [what, mark, list] of series)
      for (const [year, ofYear] of groupBy(list, (x) => financialYear(x.day))) {
        const inTurn = ofYear.toSorted((a, b) => (a.number < b.number ? -1 : 1))
        inTurn.forEach((x, i) => {
          const wanted = `${billing.prefix}${mark}/${year}/${String(i + 1).padStart(5, '0')}`
          if (x.number !== wanted) found.push(`${x.number} should be ${wanted}`)
          if (i && x.at < inTurn[i - 1]!.at) found.push(`${x.number} is older than ${inTurn[i - 1]!.number}`)
        })
        const counter = rows.counters.find((c) => c.key === `${soc.id}:${what}:${year}`)?.value
        if (counter !== ofYear.length) found.push(`${soc.id} counts ${counter} ${what}s for ${year} and has ${ofYear.length}`)
      }
  }
  for (const p of rows.payments) if ((p.status === 'confirmed') !== Boolean(p.receiptNo)) found.push(`${p.id} is ${p.status} with receipt ${p.receiptNo}`)
  return few(found)
}

/** What is on the shelf is what came in less what was used. */
function miscounted(rows: Rows): string[] {
  const moves = groupBy(rows.stockMoves, (m) => m.itemId)
  return few(rows.stockItems.flatMap((i) => {
    let left = 0
    const list = (moves.get(i.id) ?? []).toSorted((a, b) => a.createdAt!.getTime() - b.createdAt!.getTime())
    const short = list.some((m) => (left += m.delta) < 0)
    return left !== i.qty || short ? [`${i.name}: ${i.qty} on the shelf, ${left} by the book${short ? ', and once less than none' : ''}`] : []
  }))
}

describe.each(MOMENTS)('the demo, opened %s', (_when, day, time) => {
  const now = atTime(day, time)
  let rows: Rows
  beforeAll(async () => {
    rows = await compose(now)
  })
  it('points only at what is there', () => expect(lost(rows)).toEqual([]))
  it('has nothing from the future', () => expect(fromTheFuture(rows, now)).toEqual([]))
  it('has nothing back to front', () => expect(outOfOrder(rows)).toEqual([]))
  it('tells every complaint as the app would have', () => expect(untrue(rows, now)).toEqual([]))
  it('balances to the paisa', () => expect(unbalanced(rows, now)).toEqual([]))
  it('counts its store right', () => expect(miscounted(rows)).toEqual([]))
})
void [PGlite, PERSONAS, addMonths, daysBetween]
