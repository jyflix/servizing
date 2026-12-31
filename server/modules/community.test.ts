import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { atTime, DAY, HOUR, MINUTE } from '@shared/time'
import { createApp } from '../app'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

const { auditLog, documents, files, noticeReads, notices, notifications, orgs, pollVotes, pulses, residents, towers, units, users } = schema

type Person = Awaited<ReturnType<World['person']>>
let w: World
let soc: Awaited<ReturnType<World['society']>>
let admin: Person
let desk: Person
let meera: Person // owns A-101
let arun: Person // rents A-102
let guard: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id], relation: 'tenant' })
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  w.events.length = 0
})

type Notice = Parameters<Person['api']['community']['publish']>[0]
const publish = async (over: Partial<Notice> = {}, by = admin) => (await by.api.community.publish({ kind: 'general', title: 'Lift service', body: 'The lift is being serviced on Friday.', ...over })).id
const titles = async (who: Person, view?: 'mine' | 'all' | 'archive') => (await who.api.community.notices({ view })).items.map((n) => n.title)
const inbox = async (who: Person) => (await who.api.me.notifications({})).items
const upload = async (over: Partial<typeof files.$inferInsert> = {}) => {
  const id = newId('fil')
  await w.db.insert(files).values({ id, orgId: w.orgId, societyId: soc.id, ownerId: admin.userId, kind: 'document', name: 'agm.pdf', mime: 'application/pdf', size: 3, bytes: new Uint8Array([1, 2, 3]), ...over })
  return id
}
/** Tower B with one flat, B-101. */
const towerB = async () => {
  const towerId = newId('twr')
  const unitId = newId('unt')
  await w.db.insert(towers).values({ id: towerId, societyId: soc.id, name: 'B', floors: 1, perFloor: 1, sort: 1 })
  await w.db.insert(units).values({ id: unitId, societyId: soc.id, towerId, floor: 1, place: 1, number: '101', label: 'B-101', occupancy: 'owner' })
  return { towerId, unitId }
}
/** What head office's broadcast leaves behind: a notice with no society. */
const fromHeadOffice = async (over: Partial<typeof notices.$inferInsert> = {}) => {
  const hq = await w.person('hq', null, { name: 'Arjun' })
  const id = newId('ntc')
  await w.db.insert(notices).values({ id, orgId: w.orgId, societyId: null, kind: 'general', title: 'New helpline', body: 'One number for every society.', audience: 'everyone', createdBy: hq.userId, createdAt: w.clock, ...over })
  return { id, hq }
}

describe('who a notice is for', () => {
  it('follows what each person is: owner, tenant, family or staff', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    for (const audience of ['everyone', 'residents', 'owners', 'tenants', 'staff'] as const) await publish({ audience, title: audience })
    const seen = async (who: Person) => (await titles(who)).sort()
    expect(await seen(meera)).toEqual(['everyone', 'owners', 'residents'])
    expect(await seen(arun)).toEqual(['everyone', 'residents', 'tenants'])
    expect(await seen(dev)).toEqual(['everyone', 'residents'])
    expect(await seen(guard)).toEqual(['everyone', 'staff'])
    expect(await seen(admin)).toEqual(['everyone', 'staff'])
    expect(await titles(admin, 'all')).toHaveLength(5)
    expect(await titles(desk, 'all')).toHaveLength(5)
  })
  it('keeps a tower notice to that tower, and does not mix up two flats of one person', async () => {
    const b = await towerB()
    const ravi = await w.person('resident', soc.id, { name: 'Ravi', unitIds: [soc.units[2]!.id] }) // owns A-201
    await w.db.insert(residents).values({ id: newId('res'), societyId: soc.id, unitId: b.unitId, userId: ravi.userId, name: 'Ravi', relation: 'tenant', createdAt: w.clock }) // rents B-101
    await publish({ title: 'All of B', towerId: b.towerId })
    await publish({ title: 'Everyone, B', audience: 'everyone', towerId: b.towerId })
    await publish({ title: 'Owners of B', audience: 'owners', towerId: b.towerId })
    await publish({ title: 'Tenants of B', audience: 'tenants', towerId: b.towerId })
    await publish({ title: 'Owners of A', audience: 'owners', towerId: soc.towerId })
    expect((await titles(ravi)).sort()).toEqual(['All of B', 'Everyone, B', 'Owners of A', 'Tenants of B'])
    expect(await titles(meera)).toEqual(['Owners of A'])
    expect(await titles(guard)).toEqual(['Everyone, B'])
    expect((await admin.api.community.notices({ view: 'all' })).items.map((n) => n.to)).toContain('Tenants in tower B')
    // The alerts went to the same people.
    expect((await inbox(ravi)).map((n) => n.title).sort()).toEqual(['All of B', 'Everyone, B', 'Owners of A', 'Tenants of B'])
    expect((await inbox(meera)).map((n) => n.title)).toEqual(['Owners of A'])
    expect((await inbox(guard)).map((n) => n.title)).toEqual(['Everyone, B'])
  })
  it('brings head office notices to every society it runs, and to nobody else', async () => {
    const other = await w.society('NEE')
    const there = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    const { id } = await fromHeadOffice()
    expect(await titles(meera)).toEqual(['New helpline'])
    expect((await there.api.community.notices({})).items).toMatchObject([{ id, fromHeadOffice: true, by: 'Arjun' }])
    const rivalOrg = newId('org')
    await w.db.insert(orgs).values({ id: rivalOrg, name: 'Rival' })
    const theirs = await w.society('RIV', undefined, rivalOrg)
    const rival = await w.person('resident', theirs.id, { orgId: rivalOrg, unitIds: [theirs.units[0]!.id] })
    expect(await titles(rival)).toEqual([])
    expect(await message(rival.api.community.notice({ noticeId: id }))).toBe('We could not find that notice.')
  })
  it('shows nothing to a newcomer the office has not approved', async () => {
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    const id = await publish({ audience: 'everyone' })
    await admin.api.community.addDocument({ title: 'Rules', category: 'rules', fileId: await upload(), audience: 'everyone' })
    const c = newcomer.api.community
    for (const call of [c.notices({}), c.readNotice({ noticeId: id }), c.documents({}), c.polls({})]) expect(await message(call)).toBe('The office has to confirm your flat first.')
  })
})

describe('the notice feed', () => {
  it('drops a notice once it has expired and keeps it in the archive for publishers', async () => {
    const id = await publish({ expiresAt: new Date(w.clock.getTime() + HOUR) })
    expect(await titles(meera)).toEqual(['Lift service'])
    w.later(HOUR)
    expect(await titles(meera)).toEqual([])
    expect(await titles(admin, 'all')).toEqual([])
    expect((await desk.api.community.notices({ view: 'archive' })).items).toMatchObject([{ id, expired: true }])
    expect(await meera.api.community.notice({ noticeId: id })).toMatchObject({ expired: true, mine: true })
    for (const view of ['all', 'archive'] as const) for (const who of [meera, guard]) expect(await message(who.api.community.notices({ view }))).toBe('Your role does not allow this.')
  })
  it('puts pinned notices first, then the newest, a page at a time', async () => {
    await publish({ title: 'Pinned', pinned: true })
    for (let i = 1; i <= 44; i++) {
      w.later(MINUTE)
      await w.db.insert(notices).values({ id: newId('ntc'), orgId: w.orgId, societyId: soc.id, kind: 'general', title: `No. ${i}`, body: '.', createdBy: admin.userId, createdAt: w.clock })
    }
    const first = await meera.api.community.notices({})
    expect(first.items).toHaveLength(40)
    expect(first.more).toBe(true)
    expect(first.items.slice(0, 2).map((n) => n.title)).toEqual(['Pinned', 'No. 44'])
    const second = await meera.api.community.notices({ before: first.items.at(-1)!.createdAt })
    expect(second.items.map((n) => n.title)).toEqual(['No. 5', 'No. 4', 'No. 3', 'No. 2', 'No. 1'])
    expect(second.more).toBe(false)
  })
})

describe('reading, confirming and coming', () => {
  it('remembers what I have done, once', async () => {
    const id = await publish({ needsAck: true })
    expect((await meera.api.community.notices({})).items[0]).toMatchObject({ readAt: null, ackAt: null, counts: null })
    await meera.api.community.readNotice({ noticeId: id })
    const readAt = new Date(w.clock)
    w.later(MINUTE)
    await meera.api.community.readNotice({ noticeId: id })
    await meera.api.community.ackNotice({ noticeId: id })
    const ackAt = new Date(w.clock)
    w.later(MINUTE)
    await meera.api.community.ackNotice({ noticeId: id })
    expect((await meera.api.community.notices({})).items[0]).toMatchObject({ readAt, ackAt })
    expect((await arun.api.community.notices({})).items[0]).toMatchObject({ readAt: null, ackAt: null })
    const plain = await publish({ title: 'Plain' })
    expect(await message(meera.api.community.ackNotice({ noticeId: plain }))).toBe('This notice does not ask for a confirmation.')
  })
  it('does not count an office that opens a notice meant for others', async () => {
    const id = await publish({ needsAck: true })
    await admin.api.community.readNotice({ noticeId: id })
    await meera.api.community.readNotice({ noticeId: id })
    expect(await message(admin.api.community.ackNotice({ noticeId: id }))).toBe('This notice was sent to other people, so there is nothing for you to confirm.')
    expect(await admin.api.community.notice({ noticeId: id })).toMatchObject({ mine: false })
    expect((await admin.api.community.notices({ view: 'all' })).items[0]!.counts).toEqual({ read: 1, acknowledged: 0, coming: 0 })
    expect(await message(guard.api.community.readNotice({ noticeId: id }))).toBe('We could not find that notice.')
  })
  it('takes an answer until the event starts, and lets people change it', async () => {
    const id = await publish({ kind: 'event', title: 'New Year lunch', rsvp: true, startsAt: atTime('2027-01-01', '13:00'), venue: 'Clubhouse' })
    expect((await meera.api.community.notices({})).items[0]).toMatchObject({ asksRsvp: true, canAnswer: true, myAnswer: null, myPeople: null, venue: 'Clubhouse' })
    await meera.api.community.rsvp({ noticeId: id, answer: 'yes', people: 4 })
    await arun.api.community.rsvp({ noticeId: id, answer: 'yes' })
    expect((await meera.api.community.notices({})).items[0]).toMatchObject({ myAnswer: 'yes', myPeople: 4, readAt: w.clock })
    await meera.api.community.rsvp({ noticeId: id, answer: 'yes', people: 3 })
    await arun.api.community.rsvp({ noticeId: id, answer: 'no' })
    expect(await desk.api.community.noticeStats({ noticeId: id })).toMatchObject({ reach: 2, read: 2, coming: 3, notComing: 1 })
    expect((await desk.api.community.notices({ view: 'all' })).items[0]!.counts).toMatchObject({ coming: 3 })
    w.clock = atTime('2027-01-01', '13:00')
    expect(await message(meera.api.community.rsvp({ noticeId: id, answer: 'no' }))).toBe('It is too late to answer, because this has already started or ended.')
    expect((await meera.api.community.notice({ noticeId: id })).canAnswer).toBe(false)
    const plain = await publish()
    expect(await message(meera.api.community.rsvp({ noticeId: plain, answer: 'yes' }))).toBe('This notice does not ask who is coming.')
  })
})

describe('publishing', () => {
  it('alerts the people it is for and nobody else', async () => {
    const id = await publish({ audience: 'tenants', title: 'Police verification' })
    expect((await inbox(arun))[0]).toMatchObject({ kind: 'notice', title: 'Police verification', link: `/notices/${id}` })
    for (const who of [meera, guard, desk, admin]) expect(await inbox(who)).toHaveLength(0)
    expect(await admin.api.community.publish({ kind: 'general', title: 'Hello', body: 'All', audience: 'everyone' })).toMatchObject({ reach: 5 })
    expect(await inbox(admin)).toHaveLength(0)
    const [entry] = await w.db.select().from(auditLog).where(eq(auditLog.entityId, id))
    expect(entry!.summary).toBe('Farah published "Police verification" for tenants')
  })
  it('respects a muted phone, except when it is urgent', async () => {
    await meera.api.me.update({ muted: ['notices'] })
    await meera.api.me.subscribePush({ endpoint: `https://push.example/${meera.userId}`, p256dh: 'k', auth: 'a' })
    await publish()
    expect(await inbox(meera)).toHaveLength(0)
    await publish({ kind: 'urgent', title: 'Gas leak near tower A', towerId: soc.towerId })
    expect((await inbox(meera)).map((n) => n.title)).toEqual(['Gas leak near tower A'])
    await new Promise((r) => setTimeout(r, 10))
    expect(w.pushes).toMatchObject([{ title: 'Gas leak near tower A', urgent: true }])
  })
  it('says what is missing or cannot be right', async () => {
    const tomorrow = atTime('2026-12-31', '18:00')
    const tries: [Partial<Notice>, string][] = [
      [{ kind: 'meeting' }, 'Choose the day and time it starts.'],
      [{ rsvp: true }, 'Add a start time, so people know what they are saying yes to.'],
      [{ kind: 'event', startsAt: atTime('2026-12-29', '18:00') }, 'That start time has already passed.'],
      [{ expiresAt: w.clock }, 'Choose an end date that is still ahead.'],
      [{ kind: 'event', startsAt: tomorrow, expiresAt: atTime('2026-12-31', '12:00') }, 'This notice would come down before it starts. Choose a later end date.'],
      [{ audience: 'staff', towerId: soc.towerId }, 'A staff notice goes to all staff. Leave the tower out.'],
      [{ towerId: 'twr_nowhere' }, 'We could not find that tower.'],
      [{ fileId: 'fil_nowhere' }, 'We could not find the attached file. Please add it again.'],
    ]
    for (const [over, why] of tries) expect(await message(publish(over))).toBe(why)
    expect(await message(publish({ title: ' ' }))).toContain('Enter a title.')
    expect(await titles(admin, 'all')).toEqual([])
  })
  it('takes an event down at the end of its day unless told otherwise', async () => {
    await publish({ kind: 'event', title: 'Lohri', startsAt: atTime('2026-12-31', '18:00') })
    await publish({ kind: 'meeting', title: 'AGM', startsAt: atTime('2026-12-31', '18:00'), expiresAt: atTime('2027-01-05', '00:00') })
    w.clock = atTime('2026-12-31', '23:59')
    expect(await titles(meera)).toHaveLength(2)
    w.clock = atTime('2027-01-01', '00:00')
    expect(await titles(meera)).toEqual(['AGM'])
  })
  it('only takes a file and a tower from the same society', async () => {
    const other = await w.society('NEE')
    const boss = await w.person('admin', other.id)
    const file = await upload()
    const attach = 'We could not find the attached file. Please add it again.'
    expect(await message(publish({ fileId: file }, boss))).toBe(attach)
    expect(await message(publish({ fileId: await upload({ kind: 'visitor' }) }))).toBe(attach)
    expect(await message(publish({ towerId: soc.towerId }, boss))).toBe('We could not find that tower.')
    await publish({ fileId: file })
    expect((await meera.api.community.notices({})).items[0]!.file).toEqual({ id: file, name: 'agm.pdf', mime: 'application/pdf', size: 3 })
    expect((await meera.api.community.notices({})).items[0]!.by).toBe('Farah')
  })
  it('is for the office only', async () => {
    const accountant = await w.person('accountant', soc.id)
    const supervisor = await w.person('supervisor', soc.id)
    for (const who of [meera, guard, accountant, supervisor]) {
      expect(await message(publish({}, who))).toBe('Your role does not allow this.')
      expect(await message(who.api.community.noticeStats({ noticeId: 'ntc_x' }))).toBe('Your role does not allow this.')
      expect(await message(who.api.community.removeNotice({ noticeId: 'ntc_x' }))).toBe('Your role does not allow this.')
    }
    const hq = await w.person('hq', null)
    expect(await message(publish({}, hq))).toBe('Choose a society first.')
    await (await w.as(hq.token, soc.id)).community.publish({ kind: 'general', title: 'From head office', body: 'To one society' })
    expect(await titles(meera)).toEqual(['From head office'])
    expect(await message((await w.as(null)).community.notices({}))).toBe('Please sign in again.')
  })
})

describe('how a notice is doing', () => {
  it('lists who still has to read and confirm first', async () => {
    const id = await publish({ audience: 'everyone', needsAck: true })
    await meera.api.community.ackNotice({ noticeId: id })
    await arun.api.community.readNotice({ noticeId: id })
    const stats = await desk.api.community.noticeStats({ noticeId: id })
    expect(stats).toMatchObject({ notice: { id, to: 'Everyone' }, reach: 5, read: 2, acknowledged: 1, more: false })
    expect(stats.people.map((p) => `${p.name}, ${p.place}`)).toEqual(['Farah, Society admin', 'Pooja, Helpdesk', 'Suresh, Security guard', 'Arun, A-102', 'Meera, A-101'])
    expect(stats.people.at(-1)).toMatchObject({ phone: meera.phone, readAt: w.clock, ackAt: w.clock })
  })
  it('counts only this society for a notice every society got', async () => {
    const other = await w.society('NEE')
    const there = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    const { id } = await fromHeadOffice({ needsAck: true })
    for (const who of [there, meera]) await who.api.community.ackNotice({ noticeId: id })
    expect(await admin.api.community.noticeStats({ noticeId: id })).toMatchObject({ reach: 5, read: 1, acknowledged: 1 })
    expect((await admin.api.community.notices({ view: 'all' })).items[0]!.counts).toEqual({ read: 1, acknowledged: 1, coming: 0 })
    const local = await publish()
    const boss = await w.person('admin', other.id)
    expect(await message(boss.api.community.noticeStats({ noticeId: local }))).toBe('We could not find that notice.')
  })
})

describe('taking a notice down', () => {
  it('removes it from the feed and from everyone’s alerts, and remembers what it said', async () => {
    const id = await publish({ body: 'Wrong number: 98xxxxxx21' })
    await meera.api.community.readNotice({ noticeId: id })
    await desk.api.community.removeNotice({ noticeId: id })
    expect(await titles(meera)).toEqual([])
    expect(await inbox(meera)).toHaveLength(0)
    expect(await w.db.select().from(noticeReads).where(eq(noticeReads.noticeId, id))).toHaveLength(0)
    expect(await message(meera.api.community.notice({ noticeId: id }))).toBe('We could not find that notice.')
    const [entry] = await w.db.select().from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, 'notice.remove')))
    expect(entry).toMatchObject({ summary: 'Pooja removed the notice "Lift service"', data: { body: 'Wrong number: 98xxxxxx21' } })
  })
  it('leaves head office notices to head office, and other societies’ notices alone', async () => {
    const { id, hq } = await fromHeadOffice()
    // Alerts are found by the notice they are about, whoever wrote them.
    for (const noticeId of [id, 'ntc_other']) await w.db.insert(notifications).values({ id: newId('ntf'), userId: meera.userId, societyId: soc.id, kind: 'notice', title: noticeId, link: '/somewhere', data: { noticeId } })
    expect(await message(admin.api.community.removeNotice({ noticeId: id }))).toBe('Head office sent this notice, so only head office can remove it.')
    await (await w.as(hq.token, soc.id)).community.removeNotice({ noticeId: id })
    expect(await titles(meera)).toEqual([])
    expect((await inbox(meera)).map((n) => n.title)).toEqual(['ntc_other'])
    const local = await publish()
    const other = await w.society('NEE')
    const boss = await w.person('admin', other.id)
    expect(await message(boss.api.community.removeNotice({ noticeId: local }))).toBe('We could not find that notice.')
    expect(await titles(meera)).toEqual(['Lift service'])
  })
  it('takes its file along, unless a document still shows it', async () => {
    const app = createApp(w.services)
    const open = async (file: string) => (await app.request(`/api/files/${file}`, { headers: { authorization: `Bearer ${meera.token}` } })).status
    const [alone, shared] = [await upload(), await upload()]
    const [a, b] = [await publish({ fileId: alone }), await publish({ fileId: shared })]
    await admin.api.community.addDocument({ title: 'AGM minutes', category: 'minutes', fileId: shared })
    expect([await open(alone), await open(shared)]).toEqual([200, 200])
    for (const noticeId of [a, b]) await admin.api.community.removeNotice({ noticeId })
    expect([await open(alone), await open(shared)]).toEqual([404, 200])
    expect(await w.db.select({ id: files.id }).from(files).where(eq(files.societyId, soc.id))).toEqual([{ id: shared }])
  })
})

describe('polls', () => {
  type NewPoll = Parameters<Person['api']['community']['createPoll']>[0]
  const ask = async (over: Partial<NewPoll> = {}) => (await admin.api.community.createPoll({ question: 'Open the pool at 5 am?', options: ['Yes', 'No'], closesAt: new Date(w.clock.getTime() + DAY), ...over })).id
  const vote = (who: Person, pollId: string, optionId: string, unitId = who === arun ? soc.units[1]!.id : soc.units[0]!.id) => who.api.community.vote({ pollId, unitId, optionId })
  const see = async (who: Person, pollId: string) => {
    const { open, closed } = await who.api.community.polls({})
    return [...open, ...closed].find((p) => p.id === pollId)!
  }

  it('counts one vote per flat, whoever in it votes, and lets them change it', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const id = await ask()
    expect(await vote(meera, id, 'o1')).toMatchObject({ flatsVoted: 1, flatsOccupied: 6, turnoutPct: 17, options: [{ id: 'o1', label: 'Yes', votes: 1, pct: 100 }, { id: 'o2', label: 'No', votes: 0, pct: 0 }], myFlats: [{ unit: 'A-101', optionId: 'o1', votedBy: 'Meera', canVote: true, why: null }] })
    await vote(arun, id, 'o1')
    const after = await vote(dev, id, 'o2')
    expect(after).toMatchObject({ flatsVoted: 2, options: [{ votes: 1, pct: 50 }, { votes: 1, pct: 50 }], myFlats: [{ optionId: 'o2', votedBy: 'Dev' }] })
    expect((await see(meera, id)).myFlats[0]).toMatchObject({ optionId: 'o2', votedBy: 'Dev' })
    expect(w.events.some((e) => e.touch.includes('community') && e.to?.roles?.includes('resident'))).toBe(true)
  })
  it('works out turnout from occupied flats only', async () => {
    await w.db.update(units).set({ occupancy: 'vacant' }).where(and(eq(units.societyId, soc.id), eq(units.floor, 3)))
    const id = await ask()
    await vote(meera, id, 'o1')
    expect(await see(arun, id)).toMatchObject({ flatsVoted: 1, flatsOccupied: 4, turnoutPct: 25, myFlats: [{ unit: 'A-102', optionId: null }] })
  })
  it('says everyone has voted only when everyone has', async () => {
    const id = await ask()
    const more = Array.from({ length: 294 }, (_, i) => ({ id: newId('unt'), societyId: soc.id, towerId: soc.towerId, floor: 4 + i, place: 1, number: `${4 + i}01`, label: `A-${4 + i}01`, occupancy: 'owner' as const }))
    await w.db.insert(units).values(more)
    const flats = [...soc.units, ...more]
    await w.db.insert(pollVotes).values(flats.slice(1).map((u, i) => ({ pollId: id, unitId: u.id, userId: arun.userId, optionId: i ? 'o1' : 'o2', createdAt: w.clock })))
    // 299 of 300 flats, and one of them against.
    expect(await see(admin, id)).toMatchObject({ flatsVoted: 299, turnoutPct: 99, options: [{ pct: 99 }, { pct: 1 }] })
  })
  it('gives a person with two flats a vote for each', async () => {
    const ravi = await w.person('resident', soc.id, { name: 'Ravi', unitIds: [soc.units[2]!.id, soc.units[3]!.id] })
    const id = await ask()
    await vote(ravi, id, 'o1', soc.units[2]!.id)
    expect(await vote(ravi, id, 'o2', soc.units[3]!.id)).toMatchObject({ flatsVoted: 2, myFlats: [{ unit: 'A-201', optionId: 'o1' }, { unit: 'A-202', optionId: 'o2' }] })
  })
  it('keeps a resolution to owners, and an owner’s vote from their tenant', async () => {
    const landlord = await w.person('resident', soc.id, { name: 'Lata', unitIds: [soc.units[1]!.id] })
    await w.db.update(residents).set({ livesHere: false }).where(eq(residents.userId, landlord.userId))
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const id = await ask({ ownersOnly: true })
    expect((await inbox(landlord))[0]).toMatchObject({ kind: 'poll_new', body: 'Open the pool at 5 am?', link: `/polls?id=${id}` })
    for (const who of [arun, dev]) expect(await inbox(who)).toHaveLength(0)
    expect(await message(vote(arun, id, 'o1'))).toBe('Only the owner of A-102 can vote on this one.')
    expect(await message(vote(dev, id, 'o1'))).toBe('Only the owner of A-101 can vote on this one.')
    expect(await vote(landlord, id, 'o1', soc.units[1]!.id)).toMatchObject({ flatsVoted: 1 })
    expect((await see(arun, id)).myFlats).toEqual([{ unitId: soc.units[1]!.id, unit: 'A-102', optionId: null, votedBy: null, votedAt: null, canVote: false, why: 'Only the owner of A-102 can vote on this one.' }])
  })
  it('hides the count from everyone until it closes, when asked to', async () => {
    const id = await ask({ hideUntilClosed: true })
    await vote(meera, id, 'o1')
    for (const who of [meera, admin, guard]) expect(await see(who, id)).toMatchObject({ resultsHidden: true, flatsVoted: 1, options: [{ votes: null, pct: null }, { votes: null, pct: null }] })
    expect((await see(meera, id)).myFlats[0]!.optionId).toBe('o1')
    w.later(DAY)
    expect(await see(arun, id)).toMatchObject({ open: false, resultsHidden: false, options: [{ votes: 1, pct: 100 }, { votes: 0, pct: 0 }], myFlats: [{ canVote: false, why: 'This poll has closed.' }] })
  })
  it('stops at the closing time, or when the admin closes it early', async () => {
    const id = await ask({ hideUntilClosed: true })
    await vote(meera, id, 'o1')
    expect(await admin.api.community.closePoll({ pollId: id })).toMatchObject({ open: false, options: [{ votes: 1 }, { votes: 0 }] })
    expect(await message(vote(arun, id, 'o2'))).toBe('This poll has closed.')
    expect(await message(vote(meera, id, 'o2'))).toBe('This poll has closed.')
    expect(await message(admin.api.community.closePoll({ pollId: id }))).toBe('This poll has already closed.')
    const [entry] = await w.db.select().from(auditLog).where(and(eq(auditLog.entityId, id), eq(auditLog.action, 'poll.close')))
    expect(entry!.summary).toBe('Farah closed the poll "Open the pool at 5 am?" early, with 1 flat voting')
    const next = await ask()
    w.later(DAY)
    expect(await message(vote(meera, next, 'o1'))).toBe('This poll has closed.')
  })
  it('keeps one vote when a family taps together, and lets nothing in after closing', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const id = await ask()
    await Promise.all([vote(meera, id, 'o1'), vote(dev, id, 'o2'), vote(meera, id, 'o2'), vote(dev, id, 'o1')])
    expect(await w.db.select().from(pollVotes).where(eq(pollVotes.pollId, id))).toHaveLength(1)
    const late = await ask()
    const crowd = await Promise.all(soc.units.slice(2).map(async (u) => ({ u, who: await w.person('resident', soc.id, { unitIds: [u.id] }) })))
    const [closed] = await Promise.all([admin.api.community.closePoll({ pollId: late }), Promise.allSettled(crowd.map(({ u, who }) => vote(who, late, 'o1', u.id)))])
    expect((await see(admin, late)).flatsVoted).toBe(closed.flatsVoted)
  })
  it('lists open polls by closing time and pages through old ones', async () => {
    const later = await ask({ question: 'Later?', closesAt: new Date(w.clock.getTime() + 3 * DAY) })
    const sooner = await ask({ question: 'Sooner?' })
    expect((await meera.api.community.polls({})).open.map((p) => p.id)).toEqual([sooner, later])
    for (let i = 0; i < 22; i++) await w.db.insert(schema.polls).values({ id: newId('pol'), societyId: soc.id, question: `Old ${i}`, options: [{ id: 'o1', label: 'Yes' }], closesAt: new Date(w.clock.getTime() - (i + 1) * HOUR), createdBy: admin.userId })
    const first = await guard.api.community.polls({})
    expect(first.closed).toHaveLength(20)
    expect(first.more).toBe(true)
    expect(first.closed[0]).toMatchObject({ question: 'Old 0', by: 'Farah', myFlats: [] })
    expect(await guard.api.community.polls({ before: first.closed.at(-1)!.closesAt })).toMatchObject({ open: [], closed: [{ question: 'Old 20' }, { question: 'Old 21' }], more: false })
  })
  it('refuses a poll or a vote that makes no sense', async () => {
    expect(await message(ask({ closesAt: w.clock }))).toBe('Choose a closing time that is still ahead.')
    expect(await message(ask({ options: ['Yes', ' yes '] }))).toBe('Two of the answers are the same.')
    expect(await message(ask({ options: ['Yes'] }))).toContain('Give at least two answers.')
    const id = await ask()
    expect(await message(vote(meera, id, 'o9'))).toBe('Choose one of the answers shown.')
    expect(await message(vote(meera, id, 'o1', soc.units[1]!.id))).toBe('We could not find that flat.')
    await w.db.update(residents).set({ child: true }).where(eq(residents.userId, meera.userId))
    expect(await message(vote(meera, id, 'o1'))).toBe('A grown-up in the flat has to vote.')
  })
  it('is run by the admin, voted on by residents, and closed to other societies', async () => {
    const id = await ask()
    const no = 'Your role does not allow this.'
    expect(await message(desk.api.community.createPoll({ question: 'Hm?', options: ['a', 'b'], closesAt: atTime('2027-01-01', '10:00') }))).toBe(no)
    expect(await message(meera.api.community.closePoll({ pollId: id }))).toBe(no)
    expect(await message(guard.api.community.vote({ pollId: id, unitId: soc.units[0]!.id, optionId: 'o1' }))).toBe(no)
    const other = await w.society('NEE')
    const there = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    const boss = await w.person('admin', other.id)
    expect((await there.api.community.polls({})).open).toHaveLength(0)
    expect(await message(vote(there, id, 'o1', other.units[0]!.id))).toBe('We could not find that poll.')
    expect(await message(boss.api.community.closePoll({ pollId: id }))).toBe('We could not find that poll.')
  })
})

describe('documents', () => {
  it('shows each person what is meant for them', async () => {
    for (const audience of ['everyone', 'residents', 'owners', 'staff'] as const) await admin.api.community.addDocument({ title: audience, category: 'other', fileId: await upload(), audience })
    const seen = async (who: Person) => (await who.api.community.documents({})).items.map((d) => d.title).sort()
    expect(await seen(meera)).toEqual(['everyone', 'owners', 'residents'])
    expect(await seen(arun)).toEqual(['everyone', 'residents'])
    expect(await seen(guard)).toEqual(['everyone', 'staff'])
    expect(await seen(desk)).toHaveLength(4)
    const hq = await w.person('hq', null)
    expect((await (await w.as(hq.token, soc.id)).community.documents({})).items).toHaveLength(4)
    expect((await arun.api.community.documents({})).items.find((d) => d.title === 'residents')).toMatchObject({ to: 'Residents', fileName: 'agm.pdf', mime: 'application/pdf', size: 3, by: 'Farah' })
  })
  it('is added and removed by the office, with its file', async () => {
    const file = await upload()
    const { id } = await desk.api.community.addDocument({ title: 'Bye-laws', category: 'rules', fileId: file })
    expect(await message(guard.api.community.addDocument({ title: 'x', category: 'rules', fileId: file }))).toBe('Your role does not allow this.')
    expect(await message(meera.api.community.removeDocument({ documentId: id }))).toBe('Your role does not allow this.')
    const other = await w.society('NEE')
    const boss = await w.person('admin', other.id)
    expect(await message(boss.api.community.removeDocument({ documentId: id }))).toBe('We could not find that document.')
    expect(await message(boss.api.community.addDocument({ title: 'x', category: 'rules', fileId: file }))).toBe('We could not find the attached file. Please add it again.')
    expect((await boss.api.community.documents({})).items).toHaveLength(0)
    await desk.api.community.removeDocument({ documentId: id })
    expect((await meera.api.community.documents({})).items).toHaveLength(0)
    expect(await w.db.select().from(files).where(eq(files.id, file))).toHaveLength(0)
  })
  it('gives a hundred at a time', async () => {
    const fileId = await upload()
    await w.db.insert(documents).values(Array.from({ length: 101 }, (_, i) => ({ id: newId('doc'), societyId: soc.id, title: `Doc ${i}`, category: 'minutes' as const, fileId, createdBy: admin.userId, createdAt: new Date(w.clock.getTime() - i * HOUR) })))
    const first = await meera.api.community.documents({})
    expect(first.items).toHaveLength(100)
    expect(first.more).toBe(true)
    expect(await meera.api.community.documents({ before: first.items.at(-1)!.createdAt })).toMatchObject({ items: [{ title: 'Doc 100' }], more: false })
  })
})

describe('the quarterly pulse', () => {
  beforeEach(async () => {
    await w.db.update(residents).set({ createdAt: atTime('2026-10-01', '10:00') })
  })
  it('lets people settle in for a month before it asks', async () => {
    await w.db.update(residents).set({ createdAt: atTime('2026-12-10', '10:00') }).where(eq(residents.userId, meera.userId))
    w.clock = atTime('2027-01-09', '09:59')
    expect(await meera.api.community.pulse()).toEqual({ quarter: '2027-Q1', due: false, asksFrom: '2027-01-09', answer: null })
    expect((await arun.api.community.pulse()).due).toBe(true)
    w.clock = atTime('2027-01-09', '10:00')
    expect(await meera.api.community.pulse()).toEqual({ quarter: '2027-Q1', due: true, asksFrom: null, answer: null })
  })
  it('asks each resident once a quarter', async () => {
    expect(await meera.api.community.pulse()).toEqual({ quarter: '2026-Q4', due: true, asksFrom: null, answer: null })
    await meera.api.community.answerPulse({ score: 9, comment: 'Lovely lawns' })
    expect(await meera.api.community.pulse()).toEqual({ quarter: '2026-Q4', due: false, asksFrom: null, answer: { score: 9, comment: 'Lovely lawns', at: w.clock } })
    expect(await message(meera.api.community.answerPulse({ score: 1 }))).toBe('You have already answered this quarter. Thank you.')
    expect((await arun.api.community.pulse()).due).toBe(true)
    w.clock = atTime('2027-01-01', '00:01')
    expect(await meera.api.community.pulse()).toEqual({ quarter: '2027-Q1', due: true, asksFrom: null, answer: null })
    const tries = await Promise.allSettled([7, 8, 9].map((score) => meera.api.community.answerPulse({ score })))
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await w.db.select().from(pulses).where(eq(pulses.userId, meera.userId))).toHaveLength(2)
    expect(await message(arun.api.community.answerPulse({ score: 11 }))).toContain('Choose a number from 0 to 10.')
  })
  it('tells the admin about a six or less, and nobody about a seven', async () => {
    await meera.api.community.answerPulse({ score: 7 })
    expect(await inbox(admin)).toHaveLength(0)
    await arun.api.community.answerPulse({ score: 6, comment: 'The lift again' })
    const [p] = await w.db.select().from(pulses).where(eq(pulses.userId, arun.userId))
    expect(await inbox(admin)).toMatchObject([{ kind: 'low_score', title: 'A-102 scored us 6 out of 10', link: `/pulse?id=${p!.id}` }])
    for (const who of [desk, guard, meera]) expect(await inbox(who)).toHaveLength(0)
  })
  it('is only for people who live here', async () => {
    await w.db.update(residents).set({ livesHere: false }).where(eq(residents.userId, meera.userId))
    for (const who of [meera, guard, admin]) {
      expect((await who.api.community.pulse()).due).toBe(false)
      expect(await message(who.api.community.answerPulse({ score: 5 }))).toBe('This question is for people who live here.')
    }
  })
  it('adds up the score by quarter, unhappy people first', async () => {
    const old = [10, 9, 8, 3].map((score, i) => ({ score, i }))
    for (const { score, i } of old) {
      const p = await w.person('resident', soc.id, { unitIds: [soc.units[i]!.id] })
      await w.db.insert(pulses).values({ id: newId('pls'), societyId: soc.id, userId: p.userId, quarter: '2026-Q3', score, createdAt: atTime('2026-08-01', '10:00') })
    }
    await meera.api.community.answerPulse({ score: 4, comment: 'The lift again' })
    w.later(HOUR)
    await arun.api.community.answerPulse({ score: 10 })
    const now = await desk.api.community.pulseResults({})
    expect(now).toMatchObject({ quarter: '2026-Q4', more: false, quarters: [{ quarter: '2026-Q3', nps: 25, answers: 4, happy: 2, unhappy: 1, toCall: 1 }, { quarter: '2026-Q4', nps: 0, answers: 2, happy: 1, unhappy: 1, toCall: 1 }] })
    expect(now.answers).toMatchObject([{ score: 4, comment: 'The lift again', name: 'Meera', unit: 'A-101', phone: meera.phone, toCall: true, calledBy: null }, { score: 10, name: 'Arun', toCall: false }])
    expect((await desk.api.community.pulseResults({ quarter: '2026-Q3' })).answers.map((a) => a.score)[0]).toBe(3)
  })
  it('hides who said what from everyone who does not call back', async () => {
    await meera.api.community.answerPulse({ score: 4, comment: 'The lift again' })
    const committee = await w.person('resident', soc.id, { unitIds: [soc.units[2]!.id], committee: true })
    const supervisor = await w.person('supervisor', soc.id)
    for (const who of [committee, supervisor]) expect((await who.api.community.pulseResults({})).answers).toMatchObject([{ score: 4, comment: 'The lift again', name: null, unit: null, phone: null }])
    for (const who of [arun, guard]) expect(await message(who.api.community.pulseResults({}))).toBe('Your role does not allow this.')
  })
  it('records who called an unhappy resident back, once', async () => {
    await meera.api.community.answerPulse({ score: 2 })
    const pulseId = (await desk.api.community.pulseResults({})).answers[0]!.id
    const other = await w.society('NEE')
    const boss = await w.person('admin', other.id)
    expect(await message(boss.api.community.followUp({ pulseId }))).toBe('We could not find that answer.')
    expect(await message(meera.api.community.followUp({ pulseId }))).toBe('Your role does not allow this.')
    await desk.api.community.followUp({ pulseId, note: 'Lift part ordered' })
    expect(await message(admin.api.community.followUp({ pulseId }))).toBe('Pooja has already called them back.')
    expect(await admin.api.community.pulseResults({})).toMatchObject({ quarters: [{ toCall: 0 }], answers: [{ calledBy: 'Pooja', calledAt: w.clock, toCall: false }] })
    const [entry] = await w.db.select().from(auditLog).where(eq(auditLog.entityId, pulseId))
    expect(entry!.summary).toBe('Pooja called Meera back about a score of 2 out of 10: Lift part ordered')
    expect(await boss.api.community.pulseResults({})).toMatchObject({ quarter: '2026-Q4', quarters: [], answers: [] })
  })
})

it('writes alerts in the language each person reads', async () => {
  await w.db.update(users).set({ lang: 'hi' }).where(eq(users.id, arun.userId))
  await admin.api.community.createPoll({ question: 'Diwali on the lawn?', options: ['Yes', 'No'], closesAt: atTime('2027-01-05', '20:00') })
  const [alert] = await w.db.select().from(notifications).where(eq(notifications.userId, arun.userId))
  expect(alert).toMatchObject({ title: 'आपके फ्लैट का एक वोट है', body: 'Diwali on the lawn?' })
})
