import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { DAY, HOUR, istDay } from '@shared/time'
import { createApp } from '../app'
import { resetLimits } from '../core/limit'
import { schema } from '../db/client'
import { allJobs } from '../jobs'
import { BEFORE, furnish, type House, type Person } from './furnish'
import { message } from './harness'

const GONE = 'We could not find that complaint.'
const { residents, units } = schema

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
})

describe('whatever day the office writes down', () => {
  /** A flat of its own for each case, where the owner's family has just lived through a day at the gate. */
  let at = 0
  const lived = async () => {
    const { w, soc } = h
    const n = ++at
    const [a, b] = ['7', '8'].map((place) => ({ id: newId('unt'), label: `A-${n}0${place}`, place: Number(place) }))
    for (const u of [a!, b!]) await w.db.insert(units).values({ id: u.id, label: u.label, societyId: soc.id, towerId: h.soc.towerId, floor: n, place: u.place, number: u.label.slice(2), occupancy: 'owner' })
    const flat = a!
    const owner = await w.person('resident', soc.id, { name: 'Olive Owner', unitIds: [flat.id] })
    w.later(DAY)
    const { guard, accountant } = h.staff
    const [visit] = await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: `${OWNERS} guest` })
    await owner.api.gate.decide({ visitId: visit!.id, answer: 'approve' })
    await guard.api.gate.keepParcel({ unitId: flat.id, courier: `${OWNERS} courier` })
    await owner.api.gate.createPass({ unitId: flat.id, kind: 'guest', name: `${OWNERS} friend`, validFrom: w.clock, validTo: new Date(w.clock.getTime() + 9 * DAY) })
    await owner.api.security.askPermit({ unitId: flat.id, kind: 'goods_out', fromDay: istDay(w.clock), toDay: istDay(w.clock), detail: `${OWNERS} piano`, contractor: `${OWNERS} movers` })
    const ticket = await owner.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: flat.id, detail: `${OWNERS} words` })
    const claim = await owner.api.billing.claim({ unitId: flat.id, amountPaise: 700_00, method: 'upi', reference: `77770000000${n}`, paidOn: istDay(w.clock) })
    await accountant.api.billing.decide({ paymentId: claim.paymentId, decision: 'confirm' })
    await accountant.api.billing.addCharge({ unitId: flat.id, label: `${OWNERS} fine`, amountPaise: 50_00 })
    await owner.api.care.raiseSos({ kind: 'medical', note: `${OWNERS} fell` })
    w.later(HOUR)
    return { flat, owner, ticket: ticket.id, payment: claim.paymentId, reference: `77770000000${n}` }
  }
  const OWNERS = 'Pippali'
  const signIn = async (phone: string) => {
    resetLimits()
    const anyone = await h.w.as(null)
    return h.w.as((await anyone.auth.verifyCode({ phone, code: (await anyone.auth.requestCode({ phone })).shown! })).token)
  }
  type Api = Awaited<ReturnType<typeof signIn>>
  let phones = 9855590000
  const newPhone = () => String(++phones)
  const daysAgo = (n: number) => istDay(h.w.clock.getTime() - n * DAY)
  const rowOf = async (who: Person, unitId: string) => (await h.w.db.select({ id: residents.id }).from(residents).where(and(eq(residents.userId, who.userId), eq(residents.unitId, unitId))))[0]!.id
  /** What reaches one phone from now on. */
  const listenOn = (phone: string) => {
    const rang: string[] = []
    h.w.platform.sendPush = async (to, m) => {
      if (to.endpoint.endsWith(phone)) rang.push(`${m.title} ${m.body}`)
      return 'sent'
    }
    return rang
  }
  /** Everything a home shows about its flat, as one text. */
  const all = async (api: Api, unitId: string, ticketId: string) =>
    JSON.stringify(
      await Promise.all([
        api.gate.history({}), api.gate.parcels({ status: 'all' }), api.gate.passes(), api.gate.ringing(), api.security.permits({ only: 'all' }), api.care.mySos(), api.billing.myBills({ unitId }), api.tickets.mine({}),
        api.tickets.get({ ticketId }).catch((e: Error) => e.message),
      ]),
    )

  it('a tenant sees nothing of the owner who lived there until now', async () => {
    const { helpdesk } = h.staff
    const { flat, ticket, reference } = await lived()
    const phone = newPhone()
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Tina Tenant', phone, relation: 'tenant', movedInOn: daysAgo(5) })
    const tina = await signIn(phone)
    const seen = await all(tina, flat.id, ticket)
    expect(seen).not.toContain(OWNERS)
    expect(seen).not.toContain(reference)
    // What still has to be paid is there, and that it is from before.
    expect((await tina.billing.myBills({ unitId: flat.id })).nextBill).toMatchObject([{ label: 'From before you moved in', amountPaise: 50_00, source: 'other' }])
    const rang = listenOn(phone)
    await tina.me.subscribePush({ endpoint: `https://push.example/${phone}`, p256dh: 'k', auth: 'a' })
    h.w.later(2 * DAY)
    await allJobs.find((job) => job.name === 'gate.parcels')!.run(h.w.services)
    expect(rang).toEqual([])
  })
  it('nobody who joins a household, or whose date is put right, sees more than that household', async () => {
    const { helpdesk } = h.staff
    const { flat, owner, ticket, reference } = await lived()
    await helpdesk.api.people.moveOut({ unitId: flat.id, residentIds: [await rowOf(owner, flat.id)] })
    h.w.later(HOUR)
    const [his, hers] = [newPhone(), newPhone()]
    const { id } = await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Early Bird', phone: his, relation: 'tenant', movedInOn: daysAgo(20) })
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Mrs Bird', phone: hers, relation: 'family', movedInOn: daysAgo(15) })
    const both = [await signIn(his), await signIn(hers)]
    for (const seen of [await all(both[0]!, flat.id, ticket), await all(both[1]!, flat.id, ticket)]) expect(seen).not.toMatch(new RegExp(`${OWNERS}|${reference}`))
    await helpdesk.api.people.updateResident({ residentId: id, movedInOn: daysAgo(300) })
    expect(await all(both[0]!, flat.id, ticket)).not.toMatch(new RegExp(`${OWNERS}|${reference}`))
    // The day itself stays as the office wrote it.
    expect((await helpdesk.api.people.flat({ unitId: flat.id })).people.map((p) => p.movedInOn)).toEqual([daysAgo(300), daysAgo(15)])
  })
  it('an owner who moves in with the tenants does not see who came to them before', async () => {
    const { helpdesk, guard } = h.staff
    const { flat, owner } = await lived()
    const phone = newPhone()
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Tina Tenant', phone, relation: 'tenant' })
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Friend of Tina' })
    h.w.later(3 * DAY)
    await helpdesk.api.people.updateResident({ residentId: await rowOf(owner, flat.id), livesHere: true, movedInOn: daysAgo(100) })
    expect((await owner.api.gate.history({})).items).toEqual([])
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Friend of both' })
    expect((await owner.api.gate.history({})).items.map((v) => v.name)).toEqual(['Friend of both'])
    expect((await (await signIn(phone)).gate.history({})).items.map((v) => v.name)).toEqual(['Friend of both', 'Friend of Tina'])
  })
  it('somebody who buys the flat and lives elsewhere sees nothing of those before either', async () => {
    const { helpdesk, admin } = h.staff
    const { flat, owner, ticket } = await lived()
    const poll = await admin.api.community.createPoll({ question: 'A new lift?', options: ['Yes', 'No'], ownersOnly: true, closesAt: new Date(h.w.clock.getTime() + 9 * DAY) })
    await owner.api.community.vote({ pollId: poll.id, unitId: flat.id, optionId: 'o1' })
    await helpdesk.api.people.moveOut({ unitId: flat.id, residentIds: [await rowOf(owner, flat.id)] })
    h.w.later(HOUR)
    const phone = newPhone()
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Ivan Investor', phone, relation: 'owner', livesHere: false })
    const ivan = await signIn(phone)
    const seen = JSON.stringify([await ivan.security.permits({ only: 'all' }), await ivan.tickets.get({ ticketId: ticket }), await ivan.gate.history({}), await ivan.care.mySos()])
    for (const word of [OWNERS, owner.name, owner.phone]) expect(seen).not.toContain(word)
    expect((await ivan.community.polls({})).open.find((p) => p.id === poll.id)!.myFlats[0]).toMatchObject({ optionId: null, votedBy: null, canVote: true })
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
