import { and, eq } from 'drizzle-orm'
import { beforeAll, describe, expect, it } from 'vitest'
import { newId, secretToken, sha256 } from '@shared/ids'
import { addDays, atTime, DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { createApp } from '../app'
import { resetLimits } from '../core/limit'
import { schema } from '../db/client'
import { allJobs } from '../jobs'
import { BEFORE, furnish, upload, type House, type Person } from './furnish'
import { message } from './harness'

const GONE = 'We could not find that complaint.'
const { memberships, residents, sessions, tickets, units } = schema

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

describe('the owner and the tenants of one flat', () => {
  it('do not call off what the other has arranged', async () => {
    const { helpdesk } = h.staff
    const day = istDay(h.w.clock.getTime() + 2 * DAY)
    const flat = h.units.home.id
    const ask = { unitId: flat, fromDay: day, toDay: day, detail: 'Two beds' }
    const theirs = await tenant.api.security.askPermit({ ...ask, kind: 'goods_out' })
    const works = await landlord.api.security.askPermit({ ...ask, kind: 'renovation', contractor: 'Sharma and sons' })
    const can = async (who: Person) => Object.fromEntries((await who.api.security.permits({})).items.filter((p) => p.fromDay === day).map((p) => [p.kind, p.canCancel]))
    expect(await can(landlord)).toEqual({ goods_out: false, renovation: true })
    expect(await can(tenant)).toEqual({ goods_out: true, renovation: false })
    expect(await message(landlord.api.security.cancelPermit({ permitId: theirs.id }))).toBe('Kavya Tenant asked for this, so only they or the office can cancel it.')
    expect(await message(tenant.api.security.cancelPermit({ permitId: works.id }))).toBe('Suresh Landlord asked for this, so only they or the office can cancel it.')
    // Her husband may, and what the office asked for is for those who live there.
    await h.people.family.api.security.cancelPermit({ permitId: theirs.id })
    const byPhone = await helpdesk.api.security.askPermit({ ...ask, kind: 'goods_out' })
    expect(await message(landlord.api.security.cancelPermit({ permitId: byPhone.id }))).toContain('asked for this')
    await tenant.api.security.cancelPermit({ permitId: byPhone.id })
    await landlord.api.security.cancelPermit({ permitId: works.id })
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
    expect((await next.api.security.permits({ only: 'all' })).items.map((p) => p.contractor)).not.toContain('Fast Movers')
    // The owner is told about work on the flat, whoever lives there.
    expect((await landlord.api.security.permits({})).items.map((p) => p.id)).toContain(id)
    // Whatever becomes of it now is no news for them either.
    await helpdesk.api.security.cancelPermit({ permitId: id, note: 'They have left' })
    expect((await next.api.me.notifications({})).items).toEqual([])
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

describe('somebody who has left', () => {
  it('hears nothing more of what they reported or followed, and has no seat on the committee to come back to', async () => {
    const { w, soc, staff, units } = h
    const { admin, helpdesk, technician, supervisor } = staff
    const gita = await w.person('resident', soc.id, { name: 'Gita Goes', unitIds: [units.empty.id], committee: true })
    const [mine, followed] = [await gita.api.tickets.raise({ category: 'lift', sub: 'panel', place: 'Tower A' }), await helpdesk.api.tickets.raise({ category: 'lift', sub: 'noise', place: 'Tower B' })]
    await gita.api.tickets.follow({ ticketId: followed.id })
    const inbox = async () => (await w.db.select({ kind: schema.notifications.kind }).from(schema.notifications).where(eq(schema.notifications.userId, gita.userId))).map((n) => n.kind)
    await admin.api.tickets.comment({ ticketId: mine.id, note: 'The company comes on Friday' })
    expect(await inbox()).toEqual(['ticket_comment'])
    // She has asked for another flat, so she keeps the hat to wait in.
    await gita.api.auth.joinFlat({ societyId: soc.id, unitLabel: units.later.label, name: 'Gita Goes', relation: 'owner' })
    await helpdesk.api.people.moveOut({ unitId: units.empty.id, residentIds: [(await helpdesk.api.people.flat({ unitId: units.empty.id })).people[0]!.id] })
    expect((await gita.api.me.get()).active).toMatchObject({ role: 'resident', committee: false })
    await supervisor.api.expenses.add({ category: 'repairs', title: 'A new motor', amountPaise: 9000_00, on: istDay(w.clock) })
    const [asked] = (await helpdesk.api.people.requests()).items.filter((r) => r.name === 'Gita Goes')
    await helpdesk.api.people.decideRequest({ residentId: asked!.id, answer: 'reject', reason: 'Not your flat' })
    // That is the last she hears.
    await admin.api.tickets.comment({ ticketId: mine.id, note: 'They changed the panel' })
    for (const ticketId of [mine.id, followed.id]) {
      await supervisor.api.tickets.assign({ ticketId, userId: technician.userId })
      await technician.api.tickets.act({ ticketId, action: 'start' })
      await technician.api.tickets.act({ ticketId, action: 'resolve', note: 'Done', photoIds: [await upload(w, soc.id, technician, 'ticket')] })
    }
    w.later(3 * DAY)
    await allJobs.find((job) => job.name === 'tickets.autoclose')!.run(w.services)
    expect(await inbox()).toEqual(['ticket_comment', 'resident_declined'])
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
    await accountant.api.billing.addCharge({ unitId: flat.id, label: `${OWNERS} key`, amountPaise: 50_00 })
    await accountant.api.billing.addCharge({ unitId: flat.id, label: `${OWNERS} fine`, amountPaise: 20_00, source: 'fine' })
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
    const { flat, owner, ticket, reference } = await lived()
    const phone = newPhone()
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Tina Tenant', phone, relation: 'tenant', movedInOn: daysAgo(5) })
    const tina = await signIn(phone)
    const seen = await all(tina, flat.id, ticket)
    expect(seen).not.toContain(OWNERS)
    expect(seen).not.toContain(reference)
    // What still has to be paid is there as one sum, and that it is from before.
    const before = { label: 'From before you moved in', amountPaise: 70_00 }
    expect((await tina.billing.myBills({ unitId: flat.id })).nextBill).toMatchObject([{ ...before, source: 'other', sourceId: null }])
    await h.staff.accountant.api.billing.issue({ month: istDay(h.w.clock).slice(0, 7) })
    const [bill] = (await tina.billing.myBills({ unitId: flat.id })).bills
    const paper = await tina.billing.invoice({ invoiceId: bill!.id })
    expect(paper.lines.at(-1)).toMatchObject(before)
    expect(paper.lines.reduce((sum, l) => sum + l.amountPaise, 0) + paper.gstPaise).toBe(paper.totalPaise)
    expect(JSON.stringify(paper)).not.toContain(OWNERS)
    // The owner, who will be asked, sees what each of them was for.
    expect((await owner.api.billing.invoice({ invoiceId: bill!.id })).lines.map((l) => l.label)).toEqual(expect.arrayContaining([`${OWNERS} key`, `${OWNERS} fine`]))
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
  it('whoever is added before their day answers for the flat from then on, and keeps what they did until it came', async () => {
    const { helpdesk, guard } = h.staff
    const { flat, owner, ticket, reference } = await lived()
    const before = await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: `${OWNERS} aunt` })
    await helpdesk.api.people.moveOut({ unitId: flat.id, residentIds: [await rowOf(owner, flat.id)] })
    h.w.later(MINUTE)
    const [hers, his] = [newPhone(), newPhone()]
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Lata Later', phone: hers, relation: 'tenant', movedInOn: daysAgo(-15) })
    const lata = await signIn(hers)
    // Somebody who came for those who have left still stands there, and is not theirs to let in.
    expect(await lata.gate.ringing()).toEqual([])
    expect(await message(lata.gate.decide({ visitId: before[0]!.id, answer: 'approve' }))).toBe('We could not find that visit.')

    h.w.later(DAY)
    const [painter] = await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'The painter' })
    expect((await lata.gate.ringing()).map((v) => v.name)).toEqual(['The painter'])
    expect((await lata.gate.decide({ visitId: painter!.id, answer: 'approve' })).status).toBe('approved')
    await lata.gate.createPass({ unitId: flat.id, kind: 'guest', name: 'Our movers', validFrom: h.w.clock, validTo: new Date(h.w.clock.getTime() + 20 * DAY) })
    await guard.api.gate.keepParcel({ unitId: flat.id, courier: 'Curtains' })
    const theirs = async (api: Api) => [(await api.gate.history({})).items.map((v) => v.name), (await api.gate.passes()).map((p) => p.name), (await api.gate.parcels({ status: 'all' })).map((p) => p.courier)]
    const seen = [['The painter'], ['Our movers'], ['Curtains']]
    expect(await theirs(lata)).toEqual(seen)
    // The day itself changes nothing, and whoever joins them later has as much of it as they have.
    h.w.later(16 * DAY)
    await lata.people.addFamily({ unitId: flat.id, name: 'Ravi Later', phone: his })
    for (const api of [lata, await signIn(his)]) {
      expect(await theirs(api)).toEqual(seen)
      expect(await all(api, flat.id, ticket)).not.toMatch(new RegExp(`${OWNERS}|${reference}`))
    }
  })
  it('an owner who comes back some days from now sees nothing of the tenants who have been there', async () => {
    const { helpdesk, guard } = h.staff
    const { flat, owner } = await lived()
    const phone = newPhone()
    const { id } = await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Tina Tenant', phone, relation: 'tenant' })
    h.w.later(DAY)
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Friend of Tina' })
    h.w.later(DAY)
    await helpdesk.api.people.moveOut({ unitId: flat.id, residentIds: [id] })
    h.w.later(HOUR)
    await helpdesk.api.people.updateResident({ residentId: await rowOf(owner, flat.id), livesHere: true, movedInOn: daysAgo(-5) })
    for (const days of [0, 6]) {
      h.w.later(days * DAY)
      expect((await owner.api.gate.history({})).items).toEqual([])
    }
  })
  it('an owner who moves in with the tenants does not see who came to them before', async () => {
    const { helpdesk, guard } = h.staff
    const { flat, owner } = await lived()
    const phone = newPhone()
    await helpdesk.api.people.addResident({ unitId: flat.id, name: 'Tina Tenant', phone, relation: 'tenant' })
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Friend of Tina' })
    h.w.later(3 * DAY)
    // Not even those of the same morning.
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Milkman of Tina' })
    h.w.later(MINUTE)
    await helpdesk.api.people.updateResident({ residentId: await rowOf(owner, flat.id), livesHere: true, movedInOn: daysAgo(100) })
    expect((await owner.api.gate.history({})).items).toEqual([])
    await guard.api.gate.askFlat({ unitIds: [flat.id], kind: 'guest', name: 'Friend of both' })
    expect((await owner.api.gate.history({})).items.map((v) => v.name)).toEqual(['Friend of both'])
    expect((await (await signIn(phone)).gate.history({})).items.map((v) => v.name)).toEqual(['Friend of both', 'Milkman of Tina', 'Friend of Tina'])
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
  it('neither answers for the flat nor decides who belongs to it', async () => {
    const { guard, helpdesk } = h.staff
    const { neighbour } = h.people
    const unitId = h.units.next.id
    await neighbour.api.people.addFamily({ unitId, name: 'Little Dev', child: true })
    await neighbour.api.people.addFamily({ unitId, name: 'Father Dev', phone: '9855577774' })
    // Dev has found the app, and the office lets him in as the Dev who is on the list.
    const anyone = await h.w.as(null)
    const phone = '9855577773'
    const child = await h.w.as((await anyone.auth.verifyCode({ phone, code: (await anyone.auth.requestCode({ phone })).shown! })).token)
    await child.auth.joinFlat({ societyId: h.soc.id, unitLabel: h.units.next.label, name: 'Little Dev', relation: 'family' })
    const [asked] = (await helpdesk.api.people.requests()).items.filter((r) => r.phone === phone)
    await helpdesk.api.people.decideRequest({ residentId: asked!.id, answer: 'approve' })
    const people = (await child.people.myHome())[0]!.people
    expect(people.find((p) => p.isMe)).toMatchObject({ name: 'Little Dev', child: true })

    const [v] = await guard.api.gate.askFlat({ unitIds: [unitId], kind: 'child_exit', name: 'Little Dev' })
    const father = people.find((p) => p.name === 'Father Dev')!.id
    const { gate, helpers, security } = child
    const soon = { validFrom: h.w.clock, validTo: new Date(h.w.clock.getTime() + HOUR) }
    for (const ask of [
      () => gate.decide({ visitId: v!.id, answer: 'approve' }),
      // Nor by a way round: a grown-up of his own making, his own number for the guard to ring, or a pass.
      () => child.people.addFamily({ unitId, name: 'An uncle', phone: '9855577775' }),
      () => child.people.removeFamily({ residentId: father }),
      () => gate.setRules({ unitId, delivery: 'allow', cab: 'allow', homePhone: phone, callFirst: true }),
      () => gate.createPass({ unitId, kind: 'guest', name: 'A stranger', ...soon }),
      () => helpers.link({ unitId, code: h.ids.helperCode }),
      () => security.askPermit({ unitId, kind: 'goods_out', fromDay: istDay(h.w.clock), toDay: istDay(h.w.clock), detail: 'The television' }),
    ])
      expect(await message(ask())).toBe('A grown-up in the flat has to do this.')
    // The flat's phones ring, and his does not.
    expect(await gate.ringing()).toEqual([])
    expect((await neighbour.api.gate.ringing()).map((r) => r.id)).toEqual([v!.id])
    expect((await neighbour.api.gate.decide({ visitId: v!.id, answer: 'approve' })).decidedBy).toBe('Arun Neighbour')
    // Everything else of the flat is his as well, and so is the button for help.
    expect((await gate.history({})).items.map((x) => x.id)).toContain(v!.id)
    const alert = await child.care.raiseSos({ kind: 'medical' })
    expect(alert.unit).toBe(h.units.next.label)
    await child.care.cancelSos({ alertId: alert.id })
  })

  it('neither binds the family nor spends its money, and answers for what it has reported itself', async () => {
    const { neighbour } = h.people
    const unitId = h.units.next.id
    const [him] = await h.w.db.select({ userId: residents.userId }).from(residents).where(and(eq(residents.unitId, unitId), eq(residents.name, 'Little Dev')))
    const [seat] = await h.w.db.select({ id: memberships.id }).from(memberships).where(eq(memberships.userId, him!.userId!))
    const token = secretToken()
    await h.w.db.insert(sessions).values({ id: await sha256(token), userId: him!.userId!, membershipId: seat!.id, createdAt: h.w.clock, lastSeenAt: h.w.clock, expiresAt: new Date(h.w.clock.getTime() + DAY) })
    const child = await h.w.as(token)
    const fixed = async (who: typeof child) => {
      const { id } = await who.tickets.raise({ category: 'plumbing', sub: 'leak', unitId })
      await h.w.db.update(tickets).set({ status: 'resolved', resolvedAt: h.w.clock }).where(eq(tickets.id, id))
      return id
    }
    const theirs = await fixed(neighbour.api)
    for (const ask of [
      () => child.amenities.book({ amenityId: h.ids.court, unitId, startsAt: new Date(h.ids.slot.getTime() + 2 * DAY) }),
      () => child.billing.claim({ unitId, amountPaise: 100_00, method: 'upi', reference: '999988880001', paidOn: istDay(h.w.clock) }),
      () => child.tickets.act({ ticketId: theirs, action: 'close' }),
      () => child.tickets.act({ ticketId: theirs, action: 'reopen', note: 'It drips again' }),
      () => child.tickets.rate({ ticketId: theirs, stars: 1 }),
    ])
      expect(await message(ask())).toBe('A grown-up in the flat has to do this.')
    expect((await child.amenities.slots({ amenityId: h.ids.court, day: istDay(new Date(h.ids.slot.getTime() + 2 * DAY)) })).why).toBe('A grown-up at home books this.')
    expect((await child.tickets.get({ ticketId: theirs })).can).toEqual([])
    // What is booked for the flat is seen, without the button that would be refused.
    await neighbour.api.amenities.book({ amenityId: h.ids.court, unitId, startsAt: atTime(addDays(istDay(h.w.clock), 2), '07:00') })
    expect((await neighbour.api.amenities.mine()).upcoming.at(-1)).toMatchObject({ canCancel: true })
    expect((await child.amenities.mine()).upcoming.at(-1)).toMatchObject({ canCancel: false })
    const own = await fixed(child)
    expect((await child.tickets.mine({ page: 0 })).items.map((x) => [x.id, x.raisedByMe])).toEqual(expect.arrayContaining([[own, true], [theirs, false]]))
    expect(await child.tickets.act({ ticketId: own, action: 'close' })).toMatchObject({ status: 'closed' })
  })
})
