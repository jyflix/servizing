import { expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { addDays, addMonths, atTime, daysInMonth } from '@shared/time'
import type { SocietySettings } from '@shared/settings'
import { schema } from '../db/client'
import { allJobs } from '../jobs'
import { World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
/** ₹5,000 a flat and nothing else. */
const plain = (s: SocietySettings) => Object.assign(s.billing, { fixedPaisePerSqft: 5_00, servicePct: 0, capitalPaisePerSqft: 0, commonPowerPaise: 0, waterPaise: 0, gst: 'none' })

/** The dashboard says how things stood a week and a month ago. It looked on those days too, so it can be held to its word. */
it('says of last month what it said last month', async () => {
  const w = await World.create()
  const START = '2026-10-01'
  w.clock = atTime(START, '09:00')
  const soc = await w.society('GUL', plain)
  // A fixed sequence of dice, so a failure can be repeated.
  let seed = 21
  const dice = (n: number) => {
    seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0
    return ((seed ^ (seed >>> 13)) >>> 0) % n
  }
  const [vikram, farah, anil, raju, meera]: Person[] = [await w.person('accountant', soc.id), await w.person('admin', soc.id), await w.person('supervisor', soc.id), await w.person('technician', soc.id, { skills: ['plumber'] }), await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })]
  const job = (name: string) => allJobs.find((j) => j.name === name)!.run(w.services)
  const photo = async () => {
    const id = newId('fil')
    await w.db.insert(schema.files).values({ id, orgId: w.orgId, societyId: soc.id, ownerId: raju!.userId, kind: 'ticket', mime: 'image/jpeg', size: 1, bytes: new Uint8Array([1]) })
    return id
  }
  /** What can happen next to a complaint in each state, and where that leads. */
  const next: Record<string, (ticketId: string) => Promise<string>> = {
    new: async (ticketId) => (await anil!.api.tickets.assign({ ticketId, userId: raju!.userId })).status,
    assigned: async (ticketId) => (await raju!.api.tickets.act({ ticketId, action: 'start' })).status,
    in_progress: async (ticketId) => (dice(2) ? await raju!.api.tickets.act({ ticketId, action: 'hold', holdReason: 'part' }) : await raju!.api.tickets.act({ ticketId, action: 'resolve', note: 'Done', photoIds: [await photo()] })).status,
    on_hold: async (ticketId) => (await raju!.api.tickets.act({ ticketId, action: 'resume' })).status,
    resolved: async (ticketId) => (await farah!.api.tickets.act({ ticketId, action: dice(3) ? 'close' : 'reopen', note: 'Went to look' })).status,
  }
  const jobs = new Map<string, string>()
  const said = new Map<string, Awaited<ReturnType<Person['api']['society']['overview']>>>()
  let [utr, compared, everLate] = [300000000000, 0, 0]
  for (let d = 0; d < 65; d++) {
    const today = addDays(START, d)
    w.clock = atTime(today, '09:00')
    if (today.endsWith('-04')) await vikram!.api.billing.issue({ month: today.slice(0, 7) })
    const unitId = soc.units[dice(6)]!.id
    const { outstandingPaise } = await vikram!.api.billing.account({ unitId })
    if (outstandingPaise && dice(3)) await vikram!.api.billing.record({ unitId, amountPaise: dice(3) ? outstandingPaise : Math.ceil(outstandingPaise / 300_00) * 100_00, method: 'cheque', reference: String(++utr) })
    if (dice(3) === 0) {
      const { id, status } = await meera!.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: soc.units[0]!.id })
      jobs.set(id, status)
    }
    for (const [id, status] of jobs) {
      if (!next[status]) continue
      if (status !== 'resolved' && dice(9) === 0) await anil!.api.tickets.setPriority({ ticketId: id, priority: (['low', 'normal', 'high'] as const)[dice(3)]! })
      if (dice(3) === 0) jobs.set(id, await next[status](id))
    }
    w.clock = atTime(today, '09:58')
    await job('tickets.escalate')
    w.clock = atTime(today, '10:00')
    const now = await farah!.api.society.overview()
    const { complaints: c, money: m } = now
    said.set(today, now)
    everLate = Math.max(everLate, c.late)

    const month = addMonths(today.slice(0, 7), -1)
    const [week, thirty, same] = [said.get(addDays(today, -7)), said.get(addDays(today, -30)), said.get(`${month}-${String(Math.min(Number(today.slice(8)), daysInMonth(month))).padStart(2, '0')}`)]
    if (week) expect([today, c.lateLastWeek]).toEqual([today, week.complaints.late])
    if (thirty) expect([today, c.before.open, c.before.late, m!.before.overduePaise]).toEqual([today, thirty.complaints.open, thirty.complaints.late, thirty.money!.overduePaise])
    if (same) expect([today, m!.before.collectedPaise, m!.before.collectionPct]).toEqual([today, same.money!.collectedPaise, same.money!.collectionPct])
    compared += Number(Boolean(week)) + Number(Boolean(thirty)) + Number(Boolean(same))
  }
  expect(compared).toBeGreaterThan(110)
  expect(everLate).toBeGreaterThan(2)
}, 60_000)
