import { beforeEach, describe, expect, it } from 'vitest'
import { defaultSettings } from '@shared/settings'
import { deadlines } from '@shared/sla'
import { clockOf } from '@shared/ticketClock'
import { atTime, DAY, HOUR, MINUTE } from '@shared/time'
import { message } from '../test/harness'
import { ticketJobs } from './tickets'
import { act, audits, finish, give, inbox, kinds, meanwhile, meera, onDuty, photo, priya, raise, raiseCommon, raju, ramesh, setUp, soc, start, TOO_LATE, w, type Person } from './tickets.testkit'

let admin: Person
let hq: Person
beforeEach(async () => {
  await setUp()
  admin = await w.person('admin', soc.id)
  hq = await w.person('hq', null)
})

const run = (name: 'tickets.escalate' | 'tickets.autoclose') => ticketJobs.find((j) => j.name === name)!.run(w.services)
const late = async (who: Person) => (await inbox(who)).filter((n) => n.kind === 'ticket_late').map((n) => n.body)
const levels = async (ticketId: string) => (await ramesh.api.tickets.get({ ticketId })).events.filter((e) => e.kind === 'escalated').map((e) => e.data?.level)

describe('running late', () => {
  it('climbs one step at a time, and each person hears once', async () => {
    // Raised at 10:30 am: an answer is due by 2:30 pm, and the repair two days later.
    const t = await raise()
    expect([t.respondBy, t.resolveBy]).toEqual([atTime('2026-12-30', '14:30'), atTime('2027-01-01', '10:30')])
    w.clock = atTime('2026-12-30', '14:30')
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([])
    w.later(MINUTE)
    await run('tickets.escalate')
    await run('tickets.escalate')
    expect(await late(ramesh)).toEqual(['Leaking tap or pipe, A-101. Nobody has taken it up in time.'])
    expect(await late(admin)).toEqual([])
    w.clock = atTime('2027-01-01', '10:31')
    await run('tickets.escalate')
    await run('tickets.escalate')
    expect(await late(admin)).toEqual(['Leaking tap or pipe, A-101. It is past its deadline.'])
    expect(await late(hq)).toEqual([])
    // One and a half times the two days allowed.
    w.clock = atTime('2027-01-02', '10:29')
    await run('tickets.escalate')
    expect(await late(hq)).toEqual([])
    w.clock = atTime('2027-01-02', '10:30')
    await run('tickets.escalate')
    w.later(9 * DAY)
    await run('tickets.escalate')
    expect(await late(hq)).toHaveLength(1)
    expect(await late(ramesh)).toHaveLength(1)
    // Head office opens it inside the society; everyone else is already there.
    expect((await inbox(hq)).at(-1)?.link).toBe(`/hq/society/${soc.id}/complaints/${t.id}`)
    expect((await inbox(admin)).at(-1)?.link).toBe(`/complaints/${t.id}`)
    expect(await levels(t.id)).toEqual([1, 2, 3])
    expect((await meera.api.tickets.get({ ticketId: t.id })).escalation).toBe(3)
    expect(await kinds(priya)).toEqual(['ticket_new'])
  })

  it('warns the supervisor at three quarters of the time, even when somebody has it', async () => {
    // Two working days from 10:30 am: nine and a half hours today, and eight and a half of tomorrow make three quarters.
    const t = await raise()
    await give(t.id)
    await act(raju, t.id, 'accept')
    w.clock = atTime('2026-12-31', '16:29')
    await run('tickets.escalate')
    expect(await late(ramesh)).toEqual([])
    w.clock = atTime('2026-12-31', '16:30')
    await run('tickets.escalate')
    expect(await late(ramesh)).toEqual(['Leaking tap or pipe, A-101. Three quarters of its time is gone.'])
  })

  it('does not count the night against an ordinary job', async () => {
    const quick = await w.society('AMA', (s) => (s.helpdesk.sla = { plumbing: { respond: 60, resolve: 300 } }))
    const owner = await w.person('resident', quick.id, { unitIds: [quick.units[0]!.id] })
    const boss = await w.person('supervisor', quick.id)
    const head = await w.person('admin', quick.id)
    w.clock = atTime('2026-12-30', '19:50')
    const t = await owner.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: quick.units[0]!.id })
    await boss.api.tickets.assign({ ticketId: t.id, userId: boss.userId })
    await act(boss, t.id, 'accept')
    expect(t.dueAt).toEqual(atTime('2026-12-31', '12:50'))
    const told = async (at: string, who: Person) => {
      w.clock = atTime('2026-12-31', at)
      await run('tickets.escalate')
      return late(who)
    }
    // Forty-five of its three hundred minutes are gone, though thirteen of the seventeen hours are.
    expect(await told('08:35', boss)).toEqual([])
    expect(clockOf(t, w.clock.getTime())).toMatchObject({ used: 0.15, state: 'ok' })
    expect(await told('11:34', boss)).toEqual([])
    expect(await told('11:35', boss)).toEqual(['Leaking tap or pipe, A-101. Three quarters of its time is gone.'])
    // One and a half times five working hours is over at 3:20 pm, not at a quarter past nine at night.
    expect(await told('12:51', head)).toHaveLength(1)
    expect(await told('15:19', hq)).toEqual([])
    expect(await told('15:20', hq)).toHaveLength(1)
  })

  it('leaves work on hold alone, and never counts the wait against the crew', async () => {
    // Four hours allowed, one of them used before the part ran out.
    const t = await raise({ sub: 'no_water' })
    await start(t.id)
    w.later(HOUR)
    await act(raju, t.id, 'hold', { holdReason: 'part' })
    w.later(3 * DAY)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([])
    const back = await act(raju, t.id, 'resume')
    expect(back.dueAt).toEqual(new Date(w.clock.getTime() + 3 * HOUR))
    expect(clockOf(back, w.clock.getTime())).toMatchObject({ used: 0.25, state: 'ok' })
    w.later(2 * HOUR - MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([])
    w.later(MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1])
    w.later(HOUR + MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2])
    // Six working hours is one and a half times four, however long the wait was.
    w.later(2 * HOUR - 2 * MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2])
    w.later(MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2, 3])
  })

  it('tells everyone it should have told when the server was down', async () => {
    const t = await raiseCommon()
    w.later(20 * DAY)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2, 3])
    for (const who of [ramesh, admin, hq]) expect(await late(who)).toHaveLength(1)
  })

  it('says nothing about work that was finished in the same moment', async () => {
    const t = await raise()
    await start(t.id)
    w.later(20 * DAY)
    meanwhile(() => act(ramesh, t.id, 'hold', { holdReason: 'vendor' }))
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([])
  })

  it('starts again from the bottom after reopening', async () => {
    const t = await raise()
    w.clock = new Date(t.respondBy.getTime() + MINUTE)
    await run('tickets.escalate')
    await finish(t.id)
    w.later(5 * DAY)
    const again = await act(meera, t.id, 'reopen')
    expect(again.escalation).toBe(0)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1])
    // The clock a screen draws starts from the reopening too, not from five days ago.
    expect(clockOf(again, w.clock.getTime())).toMatchObject({ used: 0, state: 'ok' })
    w.clock = new Date(again.respondBy.getTime() + MINUTE)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 1])
  })
})

describe('changing how urgent it is', () => {
  const setPriority = (ticketId: string, priority: 'low' | 'normal' | 'high' | 'emergency', note?: string) => ramesh.api.tickets.setPriority({ ticketId, priority, note })

  it('makes a new promise counted from when it was raised, on the record', async () => {
    const t = await raise()
    const raisedAt = w.clock
    w.later(30 * MINUTE)
    const now = await setPriority(t.id, 'high', 'Water reaching the switchboard')
    expect({ respondBy: now.respondBy, resolveBy: now.resolveBy }).toEqual(deadlines(raisedAt, 'plumbing', 'high', defaultSettings()))
    expect(now.events.at(-1)).toMatchObject({ kind: 'priority', data: { from: 'normal', to: 'high' }, note: 'Water reaching the switchboard' })
    expect(await audits('ticket.priority')).toEqual(['Ramesh Yadav changed complaint #1 (Leaking tap or pipe) from normal to high: Water reaching the switchboard'])
    expect(await message(raju.api.tickets.setPriority({ ticketId: t.id, priority: 'low' }))).toBe('Your role does not allow this.')
    await finish(t.id)
    expect(await message(setPriority(t.id, 'low'))).toBe('This complaint is already finished.')
  })

  it('calls out everyone who can help when it becomes an emergency', async () => {
    await onDuty(raju)
    const t = await raise()
    await setPriority(t.id, 'emergency')
    for (const who of [raju, admin, priya]) expect((await inbox(who)).at(-1)).toMatchObject({ kind: 'ticket_urgent', title: 'Now an emergency: #1' })
    expect((await kinds(ramesh)).at(-1)).toBe('ticket_new')
  })

  it('lets a calmer promise climb the ladder afresh', async () => {
    const t = await raise({ sub: 'burst' })
    w.later(2 * HOUR)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2, 3])
    expect((await setPriority(t.id, 'low')).escalation).toBe(0)
    await run('tickets.escalate')
    expect(await levels(t.id)).toHaveLength(3)
    w.later(30 * DAY)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2, 3, 1, 2, 3])
  })

  it('calls nobody twice when the ladder moved while the priority was being changed', async () => {
    const t = await raise()
    w.later(5 * DAY)
    meanwhile(() => run('tickets.escalate'))
    expect((await setPriority(t.id, 'high')).escalation).toBe(3)
    await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([1, 2, 3])
  })

  it('does not call late what has been given more time at that very moment', async () => {
    const t = await raise()
    await start(t.id)
    w.later(2 * DAY + HOUR)
    meanwhile(() => setPriority(t.id, 'low'))
    for (let round = 0; round < 2; round++) await run('tickets.escalate')
    expect(await levels(t.id)).toEqual([])
    expect(await late(admin)).toEqual([])
  })

  it('gives back the time on hold on the new clock too', async () => {
    w.clock = atTime('2026-12-30', '18:00')
    const t = await raise()
    await start(t.id)
    w.clock = atTime('2026-12-30', '19:00')
    await act(raju, t.id, 'hold', { holdReason: 'part' })
    w.clock = atTime('2026-12-31', '09:00')
    await act(raju, t.id, 'resume')
    // Every hour counts from now on, but the night it stood on hold was not the crew's: one hour used, three left.
    expect((await setPriority(t.id, 'high')).dueAt).toEqual(atTime('2026-12-31', '12:00'))
    await run('tickets.escalate')
    expect([await late(ramesh), await late(hq)]).toEqual([[], []])
    // The same however the wait ended, and with a wait that is still going on.
    await act(raju, t.id, 'hold', { holdReason: 'vendor' })
    w.clock = atTime('2026-12-31', '10:00')
    await raju.api.team.askLeave({ fromDay: '2026-12-31', toDay: '2026-12-31', reason: 'Fever' })
    await admin.api.team.decideLeave({ leaveId: (await admin.api.team.leaves({ only: 'pending' })).items[0]!.id, approve: true })
    await give(t.id, ramesh)
    expect((await setPriority(t.id, 'normal')).dueAt).toEqual(atTime('2027-01-02', '09:00'))
    expect((await setPriority(t.id, 'high')).dueAt).toEqual(atTime('2026-12-31', '13:00'))
    await act(ramesh, t.id, 'hold', { holdReason: 'part' })
    w.clock = atTime('2026-12-31', '23:30')
    expect((await setPriority(t.id, 'low')).heldAt).toEqual(atTime('2026-12-31', '10:00'))
    await setPriority(t.id, 'high')
    expect((await act(ramesh, t.id, 'resume')).dueAt).toEqual(atTime('2027-01-01', '02:30'))
  })

  it('does not overwrite somebody else’s change', async () => {
    const t = await raise()
    meanwhile(() => priya.api.tickets.setPriority({ ticketId: t.id, priority: 'high' }))
    expect(await message(setPriority(t.id, 'low'))).toBe(TOO_LATE)
    await start(t.id)
    const picture = await photo(raju)
    meanwhile(() => act(raju, t.id, 'resolve', { note: 'Done', photoIds: [picture] }))
    expect(await message(setPriority(t.id, 'low'))).toBe(TOO_LATE)
  })
})

describe('silence', () => {
  it('closes a finished job after two days, tells the resident, and can still be undone', async () => {
    const flat = await finish((await raise()).id)
    const shared = await finish((await raiseCommon()).id)
    w.later(48 * HOUR - MINUTE)
    await run('tickets.autoclose')
    expect((await meera.api.tickets.get({ ticketId: flat.id })).status).toBe('resolved')
    w.later(MINUTE)
    await run('tickets.autoclose')
    const closed = await meera.api.tickets.get({ ticketId: flat.id })
    expect(closed).toMatchObject({ status: 'closed', closedAt: w.clock, closedWithCode: false })
    expect(closed.events.at(-1)).toMatchObject({ kind: 'closed', role: 'system', by: null, note: 'Closed by itself after 48 hours without an answer.', data: { silence: true } })
    expect((await ramesh.api.tickets.get({ ticketId: shared.id })).status).toBe('closed')
    const last = (await inbox(meera)).filter((n) => n.kind === 'ticket_closed')
    expect(last).toHaveLength(2)
    expect(last[0]!.body).toBe('We did not hear from you, so it closed by itself. Not fixed? You can reopen it for 7 days.')
    await run('tickets.autoclose')
    expect((await inbox(meera)).filter((n) => n.kind === 'ticket_closed')).toHaveLength(2)
    expect((await act(meera, flat.id, 'reopen')).status).toBe('new')
  })

  it('waits as long as each society has decided', async () => {
    const patient = await w.society('NEE', (s) => (s.helpdesk.autoCloseHours = 96))
    const never = await w.society('SEN', (s) => (s.helpdesk.autoCloseHours = 0))
    const made: [Person, string][] = []
    for (const place of [patient, never]) {
      const owner = await w.person('resident', place.id, { unitIds: [place.units[0]!.id] })
      const boss = await w.person('supervisor', place.id)
      const t = await owner.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: place.units[0]!.id })
      await boss.api.tickets.assign({ ticketId: t.id, userId: boss.userId })
      await act(boss, t.id, 'start')
      const { schema } = await import('../db/client')
      await w.db.insert(schema.files).values({ id: `fil_${t.id}`, orgId: w.orgId, societyId: place.id, ownerId: boss.userId, kind: 'ticket', mime: 'image/jpeg', size: 1, bytes: new Uint8Array([1]) })
      await act(boss, t.id, 'resolve', { note: 'Done', photoIds: [`fil_${t.id}`] })
      made.push([owner, t.id])
    }
    const statuses = () => Promise.all(made.map(async ([who, ticketId]) => (await who.api.tickets.get({ ticketId })).status))
    w.later(50 * HOUR)
    await run('tickets.autoclose')
    expect(await statuses()).toEqual(['resolved', 'resolved'])
    w.later(50 * HOUR)
    await run('tickets.autoclose')
    expect(await statuses()).toEqual(['closed', 'resolved'])
  })
})
