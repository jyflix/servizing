import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { cell, toCsv } from './reports'

type Soc = Awaited<ReturnType<World['society']>>
type Person = Awaited<ReturnType<World['person']>>
type Row<T extends { $inferInsert: unknown }> = Partial<T['$inferInsert']>

let w: World
let soc: Soc
let admin: Person
let ramesh: Person
let number = 0

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  ramesh = await w.person('technician', soc.id, { name: 'Ramesh', skills: ['plumber'] })
  number = 0
})

/** `HH:mm` on a day in December, in India. */
const dec = (day: number, time = '10:00') => new Date(`2026-12-${String(day).padStart(2, '0')}T${time}:00+05:30`)
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' }

async function ticket(over: Row<typeof schema.tickets>) {
  const id = newId('tkt')
  const createdAt = over.createdAt ?? dec(10)
  await w.db.insert(schema.tickets).values({ id, societyId: soc.id, number: ++number, unitId: soc.units[0]!.id, category: 'plumbing', sub: 'leak', title: 'Leaking tap', raisedBy: admin.userId, respondBy: createdAt, resolveBy: new Date(createdAt.getTime() + DAY), closeCode: '1234', createdAt, updatedAt: createdAt, ...over })
  return id
}
/** Raised on a day, fixed so many hours later. */
const fixed = (createdAt: Date, hours: number, over: Row<typeof schema.tickets> = {}) => {
  const resolvedAt = new Date(createdAt.getTime() + hours * HOUR)
  return ticket({ createdAt, resolvedAt, closedAt: resolvedAt, status: 'closed', visits: 1, assigneeId: ramesh.userId, ...over })
}
async function visit(over: Row<typeof schema.visits>) {
  const createdAt = over.createdAt ?? dec(10)
  await w.db.insert(schema.visits).values({ id: newId('vis'), societyId: soc.id, unitId: soc.units[0]!.id, kind: 'guest', name: 'Rohit', status: 'left', ...over, createdAt })
}

describe('how complaints went', () => {
  it('counts what came in, what was fixed and what missed its deadline in the period', async () => {
    await fixed(dec(5), 2)
    await fixed(dec(6), 6)
    await fixed(dec(7), 30)
    // Raised before the period and fixed in it.
    await fixed(new Date('2026-11-28T04:30:00Z'), 100, { category: 'electrical' })
    // Still open, a day past its deadline.
    await ticket({ createdAt: dec(28), assigneeId: ramesh.userId, status: 'assigned' })
    // On hold since before its deadline, so not late. Open, so not fixed.
    await ticket({ createdAt: dec(27), status: 'on_hold', heldAt: dec(27, '12:00') })
    await ticket({ createdAt: dec(20), status: 'cancelled' })
    const r = await admin.api.reports.desk(DECEMBER)
    expect(r).toMatchObject({ raised: 6, stillOpen: 2, fixed: 4, closed: 4, late: 2, onTimePct: 50, firstVisitPct: 100, medianMs: 18 * HOUR, rating: null, ratings: 0 })
    // The one from November missed its deadline in November.
    expect((await admin.api.reports.desk({ from: '2026-11-01', to: '2026-11-30' })).late).toBe(1)
    expect(r.byCategory.map((c) => [c.label, c.raised, c.fixed, c.late])).toEqual([['Plumbing', 6, 3, 2], ['Electrical', 0, 1, 0]])
  })

  it('leaves out the time a job stood on hold, which is not how far that moved its deadline', async () => {
    const step = (ticketId: string, kind: 'held' | 'resumed' | 'assigned', createdAt: Date) => w.db.insert(schema.ticketEvents).values({ id: newId('evt'), ticketId, actorId: ramesh.userId, actorRole: 'technician', kind, createdAt })
    // Thirty hours in all, twenty-six of them waiting for a part.
    const part = await fixed(dec(5), 30, { heldMs: 26 * HOUR })
    await step(part, 'assigned', dec(5, '10:05'))
    await step(part, 'held', dec(5, '12:00'))
    await step(part, 'resumed', dec(6, '14:00'))
    expect(await admin.api.reports.desk(DECEMBER)).toMatchObject({ medianMs: 4 * HOUR, onTimePct: 100, late: 0 })
    // An hour's wait in the evening can move a promise by a whole night more. The repair still took an hour and a half.
    const evening = await fixed(dec(8, '17:00'), 2.5, { heldMs: 13 * HOUR, category: 'electrical' })
    await step(evening, 'held', dec(8, '18:00'))
    await step(evening, 'assigned', dec(8, '19:00'))
    expect((await admin.api.reports.desk(DECEMBER)).byCategory.map((c) => [c.label, c.medianMs])).toEqual([['Electrical', 1.5 * HOUR], ['Plumbing', 4 * HOUR]])
  })

  it('shows each person’s work, and no average below five ratings', async () => {
    const suresh = await w.person('technician', soc.id, { name: 'Suresh' })
    for (let i = 0; i < 5; i++) await fixed(dec(5 + i), 2, { rating: i ? 5 : 3 })
    for (let i = 0; i < 4; i++) await fixed(dec(5 + i), 3, { rating: 1, assigneeId: suresh.userId })
    const back = await fixed(dec(12), 4, { assigneeId: suresh.userId, reopens: 1, visits: 2 })
    // It came back while Ramesh had it. Suresh is not blamed for that.
    await w.db.insert(schema.ticketEvents).values({ id: newId('evt'), ticketId: back, actorId: admin.userId, actorRole: 'admin', kind: 'reopened', data: { wasUserId: ramesh.userId }, createdAt: dec(12, '11:00') })
    const r = await admin.api.reports.desk(DECEMBER)
    expect(r.byCrew).toEqual([
      { userId: ramesh.userId, name: 'Ramesh', title: '', fixed: 5, onTimePct: 100, firstVisitPct: 100, medianMs: 2 * HOUR, ratings: 5, rating: 4.6, reopened: 1 },
      { userId: suresh.userId, name: 'Suresh', title: '', fixed: 5, onTimePct: 100, firstVisitPct: 80, medianMs: 3 * HOUR, ratings: 4, rating: null, reopened: 0 },
    ])
    expect(r).toMatchObject({ ratings: 9, rating: 3, starsGiven: [4, 0, 1, 0, 4], reopened: 1 })
  })

  it('goes by Indian days, and has a line for every one of them', async () => {
    await fixed(dec(5, '00:30'), 1)
    await fixed(dec(5, '23:45'), 1)
    const r = await admin.api.reports.desk({ from: '2026-12-05', to: '2026-12-07' })
    expect(r.byDay).toEqual([{ day: '2026-12-05', raised: 2, fixed: 1 }, { day: '2026-12-06', raised: 0, fixed: 1 }, { day: '2026-12-07', raised: 0, fixed: 0 }])
    expect(r).toMatchObject({ raised: 2, fixed: 2 })
    expect((await admin.api.reports.desk({ from: '2026-12-06', to: '2026-12-06' }))).toMatchObject({ raised: 0, fixed: 1 })
  })

  it('refuses days that make no sense', async () => {
    expect(await message(admin.api.reports.desk({ from: '2026-12-10', to: '2026-12-01' }))).toContain('The first day has to come before the last.')
    expect(await message(admin.api.reports.desk({ from: '2025-01-01', to: '2026-12-01' }))).toContain('Choose a year at most.')
    expect(await message(admin.api.reports.desk({ from: '2026-02-31', to: '2026-03-05' }))).toContain('Pick a date.')
  })

  it('keeps to its own society and to those who run it', async () => {
    const other = await w.society('NEE')
    const neighbour = await w.person('admin', other.id)
    await fixed(dec(5), 2, { rating: 5 })
    expect(await neighbour.api.reports.desk(DECEMBER)).toMatchObject({ raised: 0, fixed: 0, onTimePct: null, medianMs: null, byCategory: [], byCrew: [] })
    for (const role of ['guard', 'technician', 'resident'] as const) {
      const p = await w.person(role, soc.id)
      expect(await message(p.api.reports.desk(DECEMBER))).toBe('Your role does not allow this.')
      expect(await message(p.api.reports.gate(DECEMBER))).toBe('Your role does not allow this.')
      expect(await message(p.api.reports.csv({ report: 'visits', ...DECEMBER }))).toBe('Your role does not allow this.')
    }
  })
})

describe('how the gate went', () => {
  it('counts who came, by kind, hour, day and gate', async () => {
    await visit({ enteredAt: dec(10, '08:10'), createdAt: dec(10, '08:09') })
    await visit({ enteredAt: dec(10, '08:50'), createdAt: dec(10, '08:49'), kind: 'delivery', gate: 'Back gate' })
    await visit({ enteredAt: dec(11, '19:00'), createdAt: dec(11, '18:59'), kind: 'cab' })
    await visit({ enteredAt: dec(11, '17:00'), createdAt: dec(11, '16:59'), kind: 'child_exit' })
    // Asked late on the last evening of November, came in after midnight.
    await visit({ enteredAt: dec(1, '00:05'), createdAt: new Date(dec(1, '00:05').getTime() - 10 * MINUTE) })
    await visit({ createdAt: dec(10), status: 'denied' })
    const helperId = newId('hlp')
    await w.db.insert(schema.helpers).values({ id: helperId, societyId: soc.id, name: 'Sunita', kind: 'maid', code: '654321' })
    await w.db.insert(schema.helperLogs).values({ id: newId('hlg'), societyId: soc.id, helperId, day: '2026-12-10', inAt: dec(10, '08:00') })
    const r = await admin.api.reports.gate(DECEMBER)
    expect(r).toMatchObject({ entries: 5, childrenOut: 1, busiestHour: 8 })
    expect(r.byKind.map((k) => [k.kind, k.n])).toEqual([['guest', 2], ['delivery', 1], ['cab', 1], ['service', 0], ['helper', 1]])
    expect(r.byHour).toHaveLength(24)
    expect(r.byHour[8]).toEqual({ hour: 8, guest: 1, delivery: 1, cab: 0, service: 0, helper: 1, total: 3 })
    expect(r.byHour[0]).toMatchObject({ guest: 1, total: 1 })
    expect(r.byGate).toEqual([{ gate: 'Main gate', n: 4 }, { gate: 'Back gate', n: 1 }])
    expect(r.byDay.filter((d) => d.n)).toEqual([{ day: '2026-12-01', n: 1 }, { day: '2026-12-10', n: 3 }, { day: '2026-12-11', n: 1 }])
  })

  it('says how often flats answered, how fast, and how often guards decided for them', async () => {
    const rang = (seconds: number, over: Row<typeof schema.visits>) => visit({ rings: 1, askedAt: dec(10), decidedAt: new Date(dec(10).getTime() + seconds * 1000), ...over })
    await rang(10, { decidedVia: 'app' })
    await rang(20, { decidedVia: 'app', status: 'denied' })
    await rang(90, { decidedVia: 'call' })
    await rang(300, { decidedVia: 'override', overrideReason: 'Known rider' })
    await rang(0, { decidedAt: null, status: 'no_reply' })
    await rang(0, { decidedAt: null, status: 'cancelled' })
    await visit({ decidedVia: 'pass', status: 'inside', enteredAt: dec(10) })
    expect((await admin.api.reports.gate(DECEMBER)).answers).toEqual({ asked: 5, answered: 3, inApp: 2, byPhone: 1, overrides: 1, noReply: 1, turnedAway: 1, onPass: 0, flagged: 0, answeredPct: 60, medianMs: 20_000 })
  })

  it('tells of children who wanted to go out by themselves, and never as visitors', async () => {
    const child = { kind: 'child_exit', name: 'Aarav', rings: 1, askedAt: dec(10), decidedAt: dec(10) } as const
    await visit({ ...child, decidedVia: 'app', status: 'left', enteredAt: dec(10) })
    await visit({ ...child, decidedVia: 'app', status: 'denied' })
    await visit({ ...child, decidedVia: 'override', overrideReason: 'Goes to school at this hour', status: 'inside', enteredAt: dec(10) })
    // An old entry: the guard had decided, and the flat still said no before anybody came in.
    await visit({ rings: 1, decidedVia: 'app', decidedAt: dec(10), overrideReason: 'Known rider', status: 'denied' })
    expect(await admin.api.reports.gate(DECEMBER)).toMatchObject({ entries: 0, childrenOut: 2, childrenKept: 1, childrenUnasked: 1, answers: { asked: 4, answered: 3, overrides: 1, turnedAway: 1 } })
  })

  it('has nothing to say about an empty month, and nothing about the neighbours', async () => {
    const other = await w.society('NEE')
    await visit({ societyId: other.id, unitId: other.units[0]!.id, enteredAt: dec(10), rings: 1, decidedVia: 'app' })
    const r = await admin.api.reports.gate(DECEMBER)
    expect(r).toMatchObject({ entries: 0, busiestHour: null, byGate: [], answers: { asked: 0, answeredPct: null, medianMs: null } })
  })
})

describe('spreadsheet cells', () => {
  it('quotes what has to be quoted', () => {
    expect([cell('plain'), cell('a, b'), cell('say "hi"'), cell('two\nlines'), cell(null), cell(12), cell(0)]).toEqual(['plain', '"a, b"', '"say ""hi"""', '"two\nlines"', '', '12', '0'])
  })
  it('never lets a cell run as a formula, and leaves plain negative numbers alone', () => {
    expect([cell('=HYPERLINK("http://evil","x")'), cell('+91 98111'), cell('@SUM(A1)'), cell('-2+3'), cell('\t=1'), cell('＝1+1')]).toEqual(['"\'=HYPERLINK(""http://evil"",""x"")"', "'+91 98111", "'@SUM(A1)", "'-2+3", "'\t=1", "'＝1+1"])
    expect([cell('-250.00'), cell(-3), cell('-'), cell('-5 degrees')]).toEqual(['-250.00', '-3', "'-", "'-5 degrees"])
  })
  it('starts with a mark for Excel and ends every line the same way', () => {
    expect(toCsv(['Name', 'How many'], [['मीरा', 2]])).toBe('\uFEFFName,How many\r\nमीरा,2\r\n')
  })
})

describe('files to download', () => {
  const lines = (text: string) => text.slice(1).trimEnd().split('\r\n')

  it('gives complaints as a table, with times in India and safe cells', async () => {
    await fixed(dec(5), 2, { title: '=cmd|calc', fixNote: 'Changed the washer, tested', rating: 5 })
    await ticket({ createdAt: dec(6), unitId: null, place: 'Lift 1', category: 'lift', sub: 'noise', title: 'Strange noise', priority: 'high' })
    const file = await admin.api.reports.csv({ report: 'tickets', ...DECEMBER })
    expect(file).toMatchObject({ filename: 'GUL-tickets-2026-12-01-to-2026-12-31.csv', rows: 2, more: false })
    expect(lines(file.text)).toEqual([
      'Number,Raised on,Flat or place,Type,Problem,Title,Priority,Status,Assigned to,Fix by,Fixed on,Closed on,On time,Visits,Times reopened,Rating,What was done',
      `1,2026-12-05 10:00,A-101,Plumbing,Leaking tap or pipe,'=cmd|calc,Normal,Closed,Ramesh,2026-12-06 10:00,2026-12-05 12:00,2026-12-05 12:00,Yes,1,0,5,"Changed the washer, tested"`,
      '2,2026-12-06 10:00,Lift 1,Lift,Jerks or strange noise,Strange noise,High,New,,2026-12-07 10:00,,,,0,0,,',
    ])
    expect((await admin.api.society.audit({})).items[0]!.summary).toBe('Farah downloaded tickets from 1 Dec to 31 Dec')
  })

  it('gives bills, payments and spending in rupees', async () => {
    const unitId = soc.units[1]!.id
    const [invoiceId, paymentId] = [newId('inv'), newId('pay')]
    await w.db.insert(schema.invoices).values({ id: invoiceId, societyId: soc.id, unitId, number: 'GUL/26-27/00042', period: '2026-12', title: 'December 2026', issuedOn: '2026-12-01', dueOn: '2026-12-11', billedTo: 'Arun Verma', lines: [], subtotalPaise: 4000_00, gstPaise: 720_00, latePaise: 12_00, totalPaise: 4720_00, paidPaise: 720_50, status: 'part_paid' })
    await w.db.insert(schema.invoices).values({ id: newId('inv'), societyId: soc.id, unitId: soc.units[2]!.id, number: 'GUL/26-27/00043', period: '2026-12', title: 'December 2026', issuedOn: '2026-12-01', dueOn: '2026-12-11', lines: [], subtotalPaise: 100_00, totalPaise: 100_00, status: 'void' })
    await w.db.insert(schema.payments).values({ id: paymentId, societyId: soc.id, unitId, amountPaise: 720_50, method: 'upi', reference: '426912345678', status: 'confirmed', receiptNo: 'GUL-R/26-27/00007', paidOn: '2026-12-09', paidBy: 'Neha Verma', decidedBy: admin.userId, decidedAt: dec(10) })
    await w.db.insert(schema.allocations).values({ id: newId('alc'), paymentId, invoiceId, amountPaise: 720_50 })
    await w.db.insert(schema.payments).values({ id: newId('pay'), societyId: soc.id, unitId, amountPaise: 100_00, method: 'cheque', reference: '000245', status: 'rejected', receiptNo: 'GUL-R/26-27/00008', paidOn: '2026-12-10', decidedBy: admin.userId, decidedAt: dec(14), note: 'Funds insufficient' })
    await w.db.insert(schema.expenses).values({ id: newId('exp'), societyId: soc.id, category: 'diesel', title: 'Diesel for the generator', amountPaise: 18_500_00, on: '2026-12-04', status: 'paid', createdBy: admin.userId, decidedBy: admin.userId })
    const get = async (report: 'invoices' | 'payments' | 'expenses') => lines((await admin.api.reports.csv({ report, ...DECEMBER })).text).slice(1)
    // ₹12 of interest was written down a while ago. By today it is ₹38, and that is what every screen says.
    expect(await get('invoices')).toEqual(['GUL/26-27/00042,December 2026,A-102,Arun Verma,2026-12-01,2026-12-11,4000.00,720.00,4720.00,38.00,720.50,4037.50,Part paid', 'GUL/26-27/00043,December 2026,A-201,,2026-12-01,2026-12-11,100.00,0.00,100.00,0.00,0.00,0.00,Cancelled'])
    expect(await get('payments')).toEqual([
      'GUL-R/26-27/00007,2026-12-09,A-102,Neha Verma,720.50,UPI,426912345678,Confirmed,Farah,2026-12-10 10:00,',
      'GUL-R/26-27/00008,2026-12-10,A-102,,100.00,Cheque,000245,Taken back,Farah,2026-12-14 10:00,Funds insufficient',
    ])
    expect(await get('expenses')).toEqual(['2026-12-04,Diesel,Diesel for the generator,,18500.00,Paid,Farah,'])
  })

  it('hides part of a visitor’s number from those who do not manage people', async () => {
    await visit({ phone: '9811112222', vehicleNo: 'HR26CK4821', enteredAt: dec(10, '10:01'), guardId: ramesh.userId, decidedVia: 'app', decidedBy: admin.userId })
    const phone = async (p: Person) => lines((await p.api.reports.csv({ report: 'visits', ...DECEMBER })).text)[1]
    expect(await phone(admin)).toBe('2026-12-10 10:00,A-101,Guest,Rohit,,9811112222,HR 26 CK 4821,1,Main gate,Left,Farah,In the app,,2026-12-10 10:01,,Ramesh')
    expect(await phone(await w.person('supervisor', soc.id))).toContain(',98xxxxxx22,')
  })

  it('writes a child’s way out and back the right way round, and no time for what nobody saw', async () => {
    const child = { kind: 'child_exit', name: 'Aarav', guardId: ramesh.userId, decidedVia: 'app', decidedBy: admin.userId } as const
    const went = dec(10, '16:00')
    await visit({ ...child, status: 'left', enteredAt: went, leftAt: dec(10, '18:30'), leftVia: 'guard' })
    await visit({ ...child, status: 'inside', enteredAt: went, createdAt: dec(11) })
    await visit({ ...child, status: 'left', enteredAt: went, leftAt: dec(11, '03:00'), leftVia: 'system', createdAt: dec(12) })
    await visit({ ...child, status: 'denied', createdAt: dec(13) })
    await visit({ ...child, status: 'cancelled', leftVia: 'system', createdAt: dec(13, '11:00') })
    await visit({ ...child, kind: 'guest', name: 'Priya', status: 'cancelled', leftVia: 'system', createdAt: dec(13, '12:00') })
    await visit({ ...child, kind: 'guest', name: 'Rohit', status: 'left', enteredAt: went, leftAt: dec(10, '18:30'), leftVia: 'guard', createdAt: dec(14) })
    await visit({ ...child, kind: 'cab', name: 'Dev', status: 'left', enteredAt: went, leftAt: dec(11, '03:00'), leftVia: 'system', createdAt: dec(15) })
    const parcel = { ...child, kind: 'delivery', name: 'Sonu', dropAt: 'gate' } as const
    await visit({ ...parcel, status: 'leave_at_gate', createdAt: dec(16) })
    await visit({ ...parcel, status: 'leave_at_gate', leftAt: dec(17, '10:05'), leftVia: 'guard', createdAt: dec(17) })
    await visit({ ...parcel, status: 'cancelled', leftVia: 'system', createdAt: dec(18) })
    const [head, ...found] = lines((await admin.api.reports.csv({ report: 'visits', ...DECEMBER })).text).map((l) => l.split(','))
    const columns = ['Name', 'Status', 'Went out', 'Came in'].map((name) => head!.indexOf(name))
    expect(found.map((row) => columns.map((i) => row[i]))).toEqual([
      ['Aarav', 'Back', '2026-12-10 16:00', '2026-12-10 18:30'],
      ['Aarav', 'Out', '2026-12-10 16:00', ''],
      ['Aarav', 'Not seen coming back', '2026-12-10 16:00', ''],
      ['Aarav', 'Kept in', '', ''],
      ['Aarav', 'Not seen going out', '', ''],
      ['Priya', 'Not seen coming in', '', ''],
      ['Rohit', 'Left', '2026-12-10 18:30', '2026-12-10 16:00'],
      ['Dev', 'Not seen leaving', '', '2026-12-10 16:00'],
      ['Sonu', 'To be kept at the gate', '', ''],
      ['Sonu', 'Kept at the gate', '', ''],
      ['Sonu', 'No parcel written down', '', ''],
    ])
  })

  it('gives each role only the tables its own work opens', async () => {
    const may = async (p: Person) => {
      const open: string[] = []
      for (const report of ['tickets', 'invoices', 'payments', 'visits', 'expenses'] as const) await p.api.reports.csv({ report, ...DECEMBER }).then(() => open.push(report), () => {})
      return open
    }
    expect(await may(admin)).toEqual(['tickets', 'invoices', 'payments', 'visits', 'expenses'])
    expect(await may(await w.person('supervisor', soc.id))).toEqual(['tickets', 'visits'])
    expect(await may(await w.person('accountant', soc.id))).toEqual(['invoices', 'payments', 'expenses'])
    expect(await may(await w.person('resident', soc.id, { committee: true, unitIds: [soc.units[0]!.id] }))).toEqual(['tickets', 'invoices', 'payments', 'expenses'])
  })

  it('takes nothing from another society', async () => {
    const other = await w.society('NEE')
    await visit({ societyId: other.id, unitId: other.units[0]!.id })
    expect((await admin.api.reports.csv({ report: 'visits', ...DECEMBER })).rows).toBe(0)
    const hq = await w.person('hq', null)
    expect((await (await w.as(hq.token, other.id)).reports.csv({ report: 'visits', ...DECEMBER })).rows).toBe(1)
  })
})
