import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { atTime, DAY } from '@shared/time'
import { schema } from '../db/client'
import { World } from '../test/harness'
import { notify, type Audience } from './notify'

let w: World
let soc: Awaited<ReturnType<World['society']>>
beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
})
type Person = Awaited<ReturnType<World['person']>>
const tell = (to: Audience, link: string, societyId = soc.id) => notify(w.services, { orgId: w.orgId, societyId, to, kind: 'notice', params: { title: link, body: '' }, link })
const links = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.link).toReversed()

describe('a message for somebody with more than one role', () => {
  it('says which of them it is for, by how they were found', async () => {
    const farah = await w.person('admin', soc.id)
    const flat = await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    await tell({ roles: ['helpdesk', 'admin'] }, '/people/requests?id=r1')
    await tell({ unitIds: [soc.units[0]!.id] }, '/complaints/t1')
    await tell({ unitIds: [soc.units[1]!.id], roles: ['admin'] }, '/complaints/t2')
    // Everybody has this page, so it opens in either.
    await tell({ userIds: [farah.userId] }, '/notices/n1')
    await tell({ userIds: [farah.userId] }, '/resident/bills')
    const office = farah.membershipId
    expect(await links(farah)).toEqual([`/people/requests?id=r1&hat=${office}`, `/complaints/t1?hat=${flat}`, `/complaints/t2?hat=${office}`, `/notices/n1?hat=${office}&hat=${flat}`, `/resident/bills?hat=${flat}`])
  })

  it('leads the crew to the role they work in, and passes over whoever works there no longer', async () => {
    const ravi = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const crew = await w.hat(ravi, 'technician', soc.id)
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })
    await tell({ staffIds: [ravi.userId, meera.userId] }, '/complaints/t1')
    expect(await links(ravi)).toEqual([`/complaints/t1?hat=${crew}`])
    expect(await links(meera)).toEqual([])
  })

  it('leads to the pages of their flat with what is about it, also somebody who works there', async () => {
    const [flat, next] = [soc.units[0]!.id, soc.units[1]!.id]
    const [admin, desk, supervisor] = [await w.person('admin', soc.id), await w.person('helpdesk', soc.id), await w.person('supervisor', soc.id)]
    const meera = await w.person('resident', soc.id, { unitIds: [next] })
    const suresh = await w.person('guard', soc.id)
    const post = suresh.membershipId
    const home = await w.hat(suresh, 'resident', soc.id, { unitIds: [flat], committee: true })
    const hats = async (kind: string) => (await suresh.api.me.notifications({})).items.filter((n) => n.kind === kind).map((n) => n.link.split(/[?&]hat=/).slice(1)).toReversed()
    // At his post he has no page for a booking, a poll or a complaint about his tap, and a notice for residents is not shown to him there.
    await suresh.api.me.switchTo({ membershipId: home })
    const { id: hall } = await admin.api.amenities.save({ name: 'Hall', kind: 'hall', capacity: 1, shared: false, slotMinutes: 60, opensAt: '06:00', closesAt: '22:00', pricePaise: 0, weeklyLimit: 4, advanceDays: 90, needsApproval: true })
    const party = await suresh.api.amenities.book({ amenityId: hall, unitId: flat, startsAt: atTime('2027-01-02', '18:00') })
    await desk.api.amenities.decide({ bookingId: party.id, answer: 'confirm' })
    expect(await hats('booking')).toEqual([[home]])
    for (const audience of ['residents', 'owners', 'staff', 'everyone'] as const) await admin.api.community.publish({ kind: 'general', title: audience, body: 'Read this.', audience })
    expect(await hats('notice')).toEqual([[home], [home], [post], [post, home]])
    await admin.api.community.createPoll({ question: 'Paint the gate?', options: ['Yes', 'No'], closesAt: new Date(w.clock.getTime() + 3 * DAY) })
    expect(await hats('poll_new')).toEqual([[home]])
    const raju = await w.person('technician', soc.id, { skills: ['plumber', 'lift'] })
    const fix = async (ticketId: string) => {
      await supervisor.api.tickets.assign({ ticketId, userId: raju.userId })
      await raju.api.tickets.act({ ticketId, action: 'start' })
      const photoId = `fil_${ticketId.slice(4)}`
      await w.db.insert(schema.files).values({ id: photoId, orgId: w.orgId, societyId: soc.id, ownerId: raju.userId, kind: 'ticket', mime: 'image/jpeg', size: 3, bytes: new Uint8Array([1, 2, 3]) })
      await raju.api.tickets.act({ ticketId, action: 'resolve', note: 'Done', photoIds: [photoId] })
    }
    const lobby = { category: 'lift', sub: 'noise', place: 'Tower A lobby' } as const
    await fix((await suresh.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: flat })).id)
    await fix((await suresh.api.tickets.raise(lobby)).id)
    // "Me too", said at home about what a neighbour has raised.
    const shared = await meera.api.tickets.raise({ ...lobby, place: 'Tower A, floor 2' })
    await suresh.api.tickets.follow({ ticketId: shared.id })
    await fix(shared.id)
    expect([await hats('ticket_resolved'), await hats('ticket_fixed')]).toEqual([[[home], [home]], [[home]]])
    await supervisor.api.expenses.add({ category: 'repairs', title: 'Pump', amountPaise: 12_000_00, on: '2026-12-20' })
    expect(await hats('expense_waiting')).toEqual([[home]])
    // What he reports at the gate is asked for at the gate.
    await suresh.api.me.switchTo({ membershipId: post })
    await fix((await suresh.api.tickets.raise({ ...lobby, place: 'Gate 2' })).id)
    expect((await hats('ticket_resolved')).at(-1)).toContain(post)
  })

  it('says in a sign-in for one role that there is a new one or a flat, and nothing else of it', async () => {
    const [admin, suresh] = [await w.person('admin', soc.id), await w.person('guard', soc.id)]
    await w.db.update(schema.sessions).set({ viaLink: true }).where(eq(schema.sessions.userId, suresh.userId))
    const rung: string[] = []
    w.platform.sendPush = async (_, m) => {
      rung.push(m.title)
      return 'sent'
    }
    await suresh.api.me.subscribePush({ endpoint: 'https://push.example/suresh', p256dh: 'k', auth: 'a' })
    await admin.api.people.addResident({ name: suresh.name, phone: suresh.phone, unitId: soc.units[0]!.id, relation: 'owner' })
    await admin.api.community.publish({ kind: 'general', title: 'For residents', body: 'Read this.', audience: 'residents' })
    const welcome = [`Welcome to GUL Greens`]
    expect((await suresh.api.me.notifications({})).items.map((n) => n.title)).toEqual(welcome)
    await expect.poll(() => rung).toEqual(welcome)
  })

  it('tells two homes in two societies apart', async () => {
    const other = await w.society('AMA')
    const arun = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const there = await w.hat(arun, 'resident', other.id, { unitIds: [other.units[0]!.id] })
    await tell({ unitIds: [other.units[0]!.id] }, '/resident/bills', other.id)
    await tell({ unitIds: [soc.units[0]!.id] }, '/resident/bills')
    expect(await links(arun)).toEqual([`/resident/bills?hat=${there}`, `/resident/bills?hat=${arun.membershipId}`])
  })

  it('is as short as ever for everybody else, and can still be told apart once the second role comes', async () => {
    const farah = await w.person('admin', soc.id)
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    expect(await links(farah)).toEqual(['/licences?id=l1'])
    await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    expect(await links(farah)).toEqual([`/licences?id=l1&hat=${farah.membershipId}`])
  })

  it('opens the same page from the alert on their phone', async () => {
    const opened: string[] = []
    w.platform.sendPush = async (_, m) => {
      opened.push(m.link)
      return 'sent'
    }
    const farah = await w.person('admin', soc.id)
    await farah.api.me.subscribePush({ endpoint: 'https://push.example/farah', p256dh: 'k', auth: 'a' })
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    await w.hat(farah, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    await tell({ roles: ['admin'] }, '/licences?id=l1')
    await expect.poll(() => opened).toEqual(['/licences?id=l1', `/licences?id=l1&hat=${farah.membershipId}`])
  })
})

it('leads head office into the society a message is about', async () => {
  const arjun = await w.person('hq', null)
  await tell({ roles: ['admin', 'hq'] }, '/licences?id=l1')
  await tell({ roles: ['hq'] }, '/hq/people')
  expect(await links(arjun)).toEqual([`/hq/society/${soc.id}/licences?id=l1`, '/hq/people'])
  // Whoever also runs this one has the page at hand.
  const own = await w.hat(arjun, 'admin', soc.id)
  await tell({ roles: ['admin', 'hq'] }, '/licences?id=l2')
  expect((await links(arjun)).at(-1)).toBe(`/licences?id=l2&hat=${own}`)
})
