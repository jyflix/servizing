import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { DAY, HOUR, istDay } from '@shared/time'
import { createApp } from '../app'
import { schema } from '../db/client'
import { allJobs } from '../jobs'
import { BEFORE, furnish, type House, type Person } from './furnish'
import { message } from './harness'

const GONE = 'We could not find that complaint.'
const { residents } = schema

let h: House
let tenant: Person
let before: Person
let landlord: Person
beforeAll(async () => {
  h = await furnish()
  ;({ tenant, before, landlord } = h.people)
}, 60_000)

const listed = async (who: Person) => (await who.api.tickets.mine({})).items.map((t) => t.id)
const mayOpen = async (who: Person, file: string) => (await createApp(h.w.services).request(`/api/files/${file}`, { headers: { authorization: `Bearer ${who.token}` } })).status

describe('a complaint, when the family that made it has left', () => {
  it('goes to the next family while it is still open, without who made it or what they said', async () => {
    const seen = await tenant.api.tickets.get({ ticketId: h.old.inherited })
    // The flat is theirs now, so it is they who let the crew in, read out the code and say whether it is fixed.
    expect(seen).toMatchObject({ title: 'Passage light', you: { owner: true }, can: ['cancel'], raisedBy: null, contact: null })
    expect(seen.closeCode).toMatch(/^\d{4}$/)
    expect(seen.events.map((e) => [e.kind, e.by])).toEqual([['created', null]])
    for (const word of [BEFORE, before.name, before.phone, '9855500004']) expect(JSON.stringify(seen)).not.toContain(word)
    expect(await listed(tenant)).toContain(h.old.inherited)
    expect((await tenant.api.tickets.comment({ ticketId: h.old.inherited, note: 'After six, please' })).events.map((e) => [e.kind, e.by, e.note])).toEqual([['created', null, ''], ['comment', 'Kavya Tenant', 'After six, please']])
  })
  it('stays with the family that made it once it is finished, pictures included', async () => {
    const ticketId = h.old.ticket
    expect(await listed(tenant)).not.toContain(ticketId)
    const { get, act, comment } = tenant.api.tickets
    for (const call of [() => get({ ticketId }), () => act({ ticketId, action: 'reopen' }), () => comment({ ticketId, note: 'x' })]) expect(await message(call())).toBe(GONE)
    expect(await mayOpen(tenant, h.old.ticketPhoto)).toBe(404)
  })
  it('is no longer theirs to follow or to change', async () => {
    expect(await listed(before)).toEqual([])
    const { get, act, remind, comment } = before.api.tickets
    for (const ticketId of [h.old.inherited, h.old.ticket, h.ids.ticket])
      for (const call of [() => get({ ticketId }), () => act({ ticketId, action: 'cancel' }), () => act({ ticketId, action: 'reopen' }), () => remind({ ticketId }), () => comment({ ticketId, note: 'x' })]) expect(await message(call())).toBe(GONE)
  })
  it('stays open to the owner, who has let the flat to both', async () => {
    expect(await listed(landlord)).toEqual(expect.arrayContaining([h.old.ticket, h.old.inherited, h.ids.ticket]))
    expect(await landlord.api.tickets.get({ ticketId: h.old.ticket })).toMatchObject({ raisedBy: 'Asha Before', contact: null, can: [] })
  })
})

describe('what else a family leaves behind', () => {
  it('keeps how they voted to themselves, and leaves the flat its vote', async () => {
    const { admin, helpdesk } = h.staff
    const poll = await admin.api.community.createPoll({ question: 'A new gate?', options: ['Yes', 'No'], closesAt: new Date(h.w.clock.getTime() + 9 * DAY) })
    await before.api.community.vote({ pollId: poll.id, unitId: h.units.later.id, optionId: 'o1' })
    const [row] = await h.w.db.select({ id: residents.id }).from(residents).where(and(eq(residents.userId, before.userId), eq(residents.status, 'active')))
    h.w.later(DAY)
    await helpdesk.api.people.moveOut({ unitId: h.units.later.id, residentIds: [row!.id] })
    const next = await h.w.person('resident', h.soc.id, { name: 'Tara Next', unitIds: [h.units.later.id], relation: 'tenant' })
    const ours = async () => (await next.api.community.polls({})).open.find((p) => p.id === poll.id)!.myFlats[0]
    expect(await ours()).toMatchObject({ optionId: null, votedBy: null, votedAt: null, canVote: true })
    await next.api.community.vote({ pollId: poll.id, unitId: h.units.later.id, optionId: 'o2' })
    expect(await ours()).toMatchObject({ optionId: 'o2', votedBy: 'Tara Next' })
  })
  it('keeps their movers from a family that comes on the same day', async () => {
    const { helpdesk } = h.staff
    const tomorrow = istDay(h.w.clock.getTime() + DAY)
    const { id } = await tenant.api.security.askPermit({ unitId: h.units.home.id, kind: 'move_out', fromDay: tomorrow, toDay: tomorrow, contractor: 'Fast Movers', contractorPhone: '9855577771' })
    await helpdesk.api.security.decidePermit({ permitId: id, approve: true })
    h.w.later(DAY)
    await helpdesk.api.people.moveOut({ unitId: h.units.home.id, residentIds: [h.rows.tenant, h.rows.family] })
    const next = await h.w.person('resident', h.soc.id, { name: 'Ravi Next', unitIds: [h.units.home.id], relation: 'tenant' })
    expect((await next.api.security.permits({ only: 'all' })).items).toEqual([])
    // The owner is told about work on the flat, whoever lives there.
    expect((await landlord.api.security.permits({})).items.map((p) => p.id)).toContain(id)
  })
})

describe('the day people moved in', () => {
  it('begins when they were added, because the last family may have left that very morning', async () => {
    const { guard, helpdesk } = h.staff
    const { upstairs } = h.units
    await h.w.person('resident', h.soc.id, { name: 'Morning Tenant', unitIds: [upstairs.id], relation: 'tenant' })
    h.w.later(DAY)
    await guard.api.gate.askFlat({ unitIds: [upstairs.id], kind: 'guest', name: 'Came to say goodbye' })
    const parcel = await guard.api.gate.keepParcel({ unitId: upstairs.id, courier: 'For those who left' })
    h.w.later(HOUR)
    const linked = (await helpdesk.api.people.flat({ unitId: upstairs.id })).people
    await helpdesk.api.people.moveOut({ unitId: upstairs.id, residentIds: linked.filter((p) => p.livesHere).map((p) => p.id) })
    h.w.later(HOUR)
    await helpdesk.api.people.addResident({ unitId: upstairs.id, name: 'Evening Tenant', phone: '9855577781', relation: 'tenant', movedInOn: istDay(h.w.clock) })
    const signIn = async (phone: string) => {
      const anyone = await h.w.as(null)
      return h.w.as((await anyone.auth.verifyCode({ phone, code: (await anyone.auth.requestCode({ phone })).shown! })).token)
    }
    const evening = await signIn('9855577781')
    h.w.later(HOUR)
    await guard.api.gate.askFlat({ unitIds: [upstairs.id], kind: 'guest', name: 'Came to say hello' })
    // Somebody who joins the household later has no more of that day than the others.
    h.w.later(2 * DAY)
    await evening.people.addFamily({ unitId: upstairs.id, name: 'Late Wife', phone: '9855577782' })
    const wife = await signIn('9855577782')
    for (const who of [evening, wife]) {
      expect((await who.gate.history({})).items.map((v) => v.name)).toEqual(['Came to say hello'])
      expect(await who.gate.parcels({})).toEqual([])
    }
    const heard: string[] = []
    await evening.me.subscribePush({ endpoint: 'https://push.example/evening', p256dh: 'k', auth: 'a' })
    h.w.platform.sendPush = async (to, m) => {
      if (to.endpoint.endsWith('/evening')) heard.push(m.title)
      return 'sent'
    }
    await allJobs.find((job) => job.name === 'gate.parcels')!.run(h.w.services)
    expect(heard).toEqual([])
    expect((await guard.api.gate.parcels({})).map((p) => p.id)).toContain(parcel.id)
  })
  it('starts afresh for an owner who comes back to a flat they had let', async () => {
    const { helpdesk, guard } = h.staff
    // The office leaves the old date as it was: the page sends it along with everything else.
    const [was] = await h.w.db.select().from(residents).where(eq(residents.id, h.rows.landlord))
    const [next] = await h.w.db.select({ id: residents.id }).from(residents).where(and(eq(residents.unitId, h.units.home.id), eq(residents.name, 'Ravi Next')))
    h.w.later(DAY)
    await helpdesk.api.people.moveOut({ unitId: h.units.home.id, residentIds: [next!.id] })
    await helpdesk.api.people.updateResident({ residentId: h.rows.landlord, livesHere: true, movedInOn: istDay(was!.createdAt) })
    await guard.api.gate.askFlat({ unitIds: [h.units.home.id], kind: 'guest', name: 'A friend of the owner' })
    expect((await landlord.api.gate.history({})).items.map((v) => v.name)).toEqual(['A friend of the owner'])
    expect(await landlord.api.gate.passes()).toEqual([])
    for (const file of [h.files.visitor, h.old.visitPhoto, h.files.parcel]) expect(await mayOpen(landlord, file)).toBe(404)
  })
  it('is never before the last household left, whatever the office types', async () => {
    const { helpdesk } = h.staff
    const today = istDay(h.w.clock)
    await helpdesk.api.people.moveOut({ unitId: h.units.home.id, residentIds: [h.rows.landlord] })
    const { id } = await helpdesk.api.people.addResident({ unitId: h.units.home.id, name: 'Early Bird', phone: '9855577772', relation: 'owner', movedInOn: '2026-12-01' })
    // Someone who joins a household that is already there shares its time, so their date stays.
    const wife = await helpdesk.api.people.addResident({ unitId: h.units.home.id, name: 'Mrs Bird', relation: 'family', movedInOn: '2026-12-05' })
    const day = async (row: string) => (await h.w.db.select({ on: residents.movedInOn }).from(residents).where(eq(residents.id, row)))[0]!.on
    expect([await day(id), await day(wife.id)]).toEqual([today, '2026-12-05'])
  })
})

describe('a child with a phone of its own', () => {
  it('cannot be the one who answers for the flat', async () => {
    const { guard } = h.staff
    await h.people.neighbour.api.people.addFamily({ unitId: h.units.next.id, name: 'Little Dev', phone: '9855577773', child: true })
    const anyone = await h.w.as(null)
    const { shown } = await anyone.auth.requestCode({ phone: '9855577773' })
    const child = await h.w.as((await anyone.auth.verifyCode({ phone: '9855577773', code: shown! })).token)
    const [v] = await guard.api.gate.askFlat({ unitIds: [h.units.next.id], kind: 'child_exit', name: 'Little Dev' })
    expect(await message(child.gate.decide({ visitId: v!.id, answer: 'approve' }))).toBe('A grown-up in the flat has to answer this.')
    expect((await h.people.neighbour.api.gate.decide({ visitId: v!.id, answer: 'approve' })).decidedBy).toBe('Arun Neighbour')
  })
})
