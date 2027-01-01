import { and, desc, eq, inArray, ne } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { defaultSettings, MUTABLE_TOPICS, type SocietySettings } from '@shared/settings'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { runDueJobs } from '../core/jobs'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { careJobs } from './care'

type Person = Awaited<ReturnType<World['person']>>
let w: World
let soc: Awaited<ReturnType<World['society']>>
let guard: Person
let helpdesk: Person
let meera: Person
let dev: Person
let arun: Person

/** Meera and Dev share A-101. Arun lives next door in A-102. */
beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  helpdesk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
  w.events.length = 0
})

const settled = () => new Promise((r) => setTimeout(r, 10))
const phone = async (...people: Person[]) => {
  for (const p of people) await p.api.me.subscribePush({ endpoint: `https://push.example/${p.name}`, p256dh: 'k', auth: 'a' })
}
const buzzed = async () => {
  await settled()
  return w.pushes.map((p) => p.endpoint.split('/').at(-1)).sort()
}
const inbox = (p: Person) => w.db.select().from(schema.notifications).where(eq(schema.notifications.userId, p.userId)).orderBy(desc(schema.notifications.createdAt))
const events = (type: string) => w.events.filter((e) => e.type === type)
const lastAudit = async (action: string) => (await w.db.select().from(schema.auditLog).where(and(eq(schema.auditLog.societyId, soc.id), eq(schema.auditLog.action, action))).orderBy(desc(schema.auditLog.createdAt)).limit(1))[0]?.summary

describe('raising an SOS', () => {
  it('reaches guards, supervisors, helpdesk, admin and the family at once, and nobody else', async () => {
    const supervisor = await w.person('supervisor', soc.id, { name: 'Anil' })
    const admin = await w.person('admin', soc.id, { name: 'Farah' })
    const plumber = await w.person('technician', soc.id, { name: 'Ramesh' })
    await phone(guard, supervisor, helpdesk, admin, meera, dev, arun, plumber)
    const alert = await meera.api.care.raiseSos({ kind: 'medical', note: 'Chest pain' })
    expect(alert).toMatchObject({ status: 'active', unit: 'A-101', unconfirmed: false, tower: 'A', floor: 1, name: 'Meera', mine: true, told: 5, respondSeconds: null })
    expect(alert.cancelUntil!.getTime() - w.clock.getTime()).toBe(MINUTE)
    expect(await buzzed()).toEqual(['Anil', 'Dev', 'Farah', 'Pooja', 'Suresh'])
    expect(w.pushes[0]).toMatchObject({ title: 'SOS: Medical help at A-101', urgent: true })

    // By name, and not by role or society: their app may be on another of their roles just now.
    const [live] = events('sos')
    expect(live!.data).toEqual({ id: alert.id, kind: 'medical', unit: 'A-101', name: 'Meera', drill: false })
    expect(live!.societyId).toBeNull()
    expect(live!.to!.roles).toBeUndefined()
    expect(live!.to!.userIds!.sort()).toEqual([guard, supervisor, helpdesk, admin, meera, dev].map((p) => p.userId).sort())
    expect((await dev.api.care.mySos()).open[0]).toMatchObject({ id: alert.id, mine: false, cancelUntil: null })
    expect((await arun.api.care.mySos()).open).toHaveLength(0)
    expect(await lastAudit('care.sos')).toBe('Meera raised an SOS (medical) at A-101')
  })

  it('cannot be muted', async () => {
    await phone(guard)
    await guard.api.me.update({ muted: [...MUTABLE_TOPICS] })
    await meera.api.care.raiseSos({ kind: 'fire' })
    expect(await buzzed()).toEqual(['Suresh'])
  })

  it('stays one alert however often it is pressed', async () => {
    const taps = await Promise.all([meera.api.care.raiseSos({ kind: 'medical' }), meera.api.care.raiseSos({ kind: 'medical' }), meera.api.care.raiseSos({ kind: 'medical' })])
    expect(new Set(taps.map((t) => t.id)).size).toBe(1)
    expect(taps.map((t) => t.told)).toEqual([3, 3, 3])
    expect(events('sos')).toHaveLength(1)
    expect((await guard.api.care.active()).alerts).toHaveLength(1)
  })

  it('rings everyone again when it is pressed again after a minute', async () => {
    await phone(guard)
    const first = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(2 * MINUTE)
    expect((await meera.api.care.raiseSos({ kind: 'medical' })).id).toBe(first.id)
    expect(events('sos')).toHaveLength(2)
    expect(await buzzed()).toEqual(['Suresh', 'Suresh'])
    expect(await inbox(guard)).toHaveLength(1)
    expect(await lastAudit('care.sos')).toBe('Meera pressed SOS again at A-101 (medical)')
  })

  it('is a new emergency once somebody had answered: that alert wakes nobody any more', async () => {
    await phone(guard)
    const first = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(20_000)
    await guard.api.care.ackSos({ alertId: first.id })
    // Another finger on the button, or the same one twice, is still the call that was just answered.
    w.later(30_000)
    expect(await meera.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ id: first.id, status: 'acknowledged' })
    w.pushes.length = 0
    w.events.length = 0
    w.later(MINUTE)
    const second = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(second).toMatchObject({ status: 'active', ackBy: null })
    expect(second.id).not.toBe(first.id)
    await settled()
    expect(await buzzed()).toEqual(['Suresh'])
    expect(events('sos').map((e) => e.data!.id)).toEqual([second.id])
    expect(events('sos_end').map((e) => e.data!.id)).toEqual([first.id])
    expect((await guard.api.care.active()).alerts.map((a) => [a.id, a.status])).toEqual([[second.id, 'active']])
    expect((await meera.api.care.mySos()).open.map((a) => a.id)).toEqual([second.id])
    expect(await lastAudit('care.sos')).toBe('Meera raised an SOS (medical) at A-101')
  })

  it('does not undo an answer that has only just been given', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    // Nobody for five minutes. Then the guard says that he is coming, and in that very moment she presses again.
    w.later(5 * MINUTE)
    await guard.api.care.ackSos({ alertId: id })
    w.later(3000)
    w.events.length = 0
    expect(await meera.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ id, status: 'acknowledged', ackBy: 'Suresh', again: false })
    expect(events('sos')).toHaveLength(0)
  })

  it('is a new emergency once the old one has stopped ringing', async () => {
    const first = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(10 * MINUTE)
    expect((await meera.api.care.raiseSos({ kind: 'medical' })).id).toBe(first.id)
    w.later(1000)
    const second = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(second.id).not.toBe(first.id)
    expect((await guard.api.care.sosHistory({})).items.find((a) => a.id === first.id)).toMatchObject({ outcome: 'Closed when a new alert was raised.', respondSeconds: null })
  })

  it('passes on what is new, and never lets a vague tap hide what was already said', async () => {
    const first = await meera.api.care.raiseSos({ kind: 'other' })
    expect(await meera.api.care.raiseSos({ kind: 'fire', note: 'Kitchen' })).toMatchObject({ id: first.id, kind: 'fire', note: 'Kitchen' })
    expect(await meera.api.care.raiseSos({ kind: 'other' })).toMatchObject({ id: first.id, kind: 'fire', note: 'Kitchen' })
    expect(events('sos').map((e) => e.data!.kind)).toEqual(['other', 'fire'])
  })

  it('treats a call long after a forgotten alert as a new emergency', async () => {
    const old = await meera.api.care.raiseSos({ kind: 'medical' })
    await guard.api.care.ackSos({ alertId: old.id })
    w.later(45 * MINUTE)
    const fresh = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(fresh.id).not.toBe(old.id)
    expect(fresh).toMatchObject({ status: 'active', ackBy: null })
    expect((await guard.api.care.active()).alerts.map((a) => a.id)).toEqual([fresh.id])
    expect((await guard.api.care.sosHistory({})).items.find((a) => a.id === old.id)!.outcome).toBe('Closed when a new alert was raised.')
  })

  it('sends help only to the caller’s own flat', async () => {
    expect(await message(arun.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id }))).toBe('We could not find that flat.')
    expect((await arun.api.care.raiseSos({ kind: 'medical', unitId: soc.units[1]!.id })).unit).toBe('A-102')
  })

  it('goes to where the caller lives, and leaves the landlord out of the tenant’s emergency', async () => {
    const [mine, letOut] = [soc.units[2]!, soc.units[0]!]
    const owner = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [letOut.id, mine.id] })
    await w.db.update(schema.residents).set({ livesHere: false }).where(and(eq(schema.residents.userId, owner.userId), eq(schema.residents.unitId, letOut.id)))
    await w.db.update(schema.residents).set({ relation: 'tenant' }).where(eq(schema.residents.userId, meera.userId))
    await meera.api.care.raiseSos({ kind: 'medical' })
    expect(events('sos')[0]!.to!.userIds).not.toContain(owner.userId)
    expect(await inbox(owner)).toHaveLength(0)
    expect((await owner.api.care.mySos()).open).toHaveLength(0)
    expect((await owner.api.care.raiseSos({ kind: 'medical', unitId: letOut.id })).unit).toBe(mine.label)

    const absent = await w.person('resident', soc.id, { name: 'Rohan', unitIds: [letOut.id] })
    await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.userId, absent.userId))
    expect(await absent.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ unitId: null, unit: 'GUL Greens', name: 'Rohan', unconfirmed: false })
  })

  it('hears somebody the office has not approved yet, without alarming the flat they claim', async () => {
    const newcomer = await w.person('resident', soc.id, { name: 'Zoya', unitIds: [soc.units[0]!.id], status: 'pending' })
    const alert = await newcomer.api.care.raiseSos({ kind: 'security', unitId: soc.units[0]!.id, note: 'Someone at the door' })
    expect(alert).toMatchObject({ unitId: null, unit: 'A-101', unconfirmed: true, name: 'Zoya', note: 'Someone at the door' })
    expect((await inbox(guard))[0]).toMatchObject({ title: 'SOS: Security at A-101', body: 'Zoya needs help now. GUL Greens' })
    expect((await guard.api.care.active()).alerts[0]).toMatchObject({ unconfirmed: true, people: [] })
    expect(await inbox(meera)).toHaveLength(0)
    expect(await message(newcomer.api.care.raiseSos({ kind: 'security', unitId: soc.units[1]!.id }))).toBe('We could not find that flat.')
  })

  it('does not let somebody nobody has confirmed ring the guards over and over, and still hears them', async () => {
    // The job also rings for alerts that earlier tests left open, so only this guard's phone counts.
    await guard.api.me.subscribePush({ endpoint: `https://push.example/${guard.userId}`, p256dh: 'k', auth: 'a' })
    const newcomer = await w.person('resident', soc.id, { name: 'Zoya', unitIds: [soc.units[0]!.id], status: 'pending' })
    const press = async (who: Person) => (await who.api.care.raiseSos({ kind: 'fire' })).id
    const rang = async () => {
      await settled()
      return w.pushes.filter((p) => p.title.startsWith('SOS') && p.endpoint.endsWith(guard.userId)).length
    }
    for (let i = 0; i < 8; i++) await newcomer.api.care.cancelSos({ alertId: await press(newcomer) })
    expect(await rang()).toBe(3)
    // One more, and this one stays. Every screen shows it at once, and the phones ring with the next round.
    w.events.length = 0
    const alertId = await press(newcomer)
    expect(events('sos').map((e) => e.data?.id)).toEqual([alertId])
    expect((await guard.api.care.active()).alerts.map((a) => a.id)).toEqual([alertId])
    expect(await rang()).toBe(3)
    w.later(MINUTE + 1000)
    await runDueJobs(w.services, careJobs)
    expect(await rang()).toBe(4)
    // A flat the office knows is never slowed down.
    for (let i = 0; i < 5; i++) await meera.api.care.cancelSos({ alertId: await press(meera) })
    expect(await rang()).toBe(9)
  })

  it('counts every ring, also from two societies in turn and with something else wrong each time', async () => {
    const other = await w.society('NEE')
    const there = await w.person('guard', other.id, { name: 'Bala' })
    await phone(guard, there)
    const newcomer = await w.person('resident', soc.id, { name: 'Zoya', unitIds: [soc.units[0]!.id], status: 'pending' })
    const second = await w.hat(newcomer, 'resident', other.id, { unitIds: [other.units[0]!.id], status: 'pending' })
    for (let i = 0; i < 10; i++) {
      await newcomer.api.care.raiseSos({ kind: 'medical', role: i % 2 ? second : newcomer.membershipId })
      w.later(5000)
    }
    await settled()
    // The three that rang, and what became of them. The others were only seen on the screens, and so was their end.
    expect(w.pushes.map((p) => p.title)).toEqual(['SOS: Medical help at A-101', 'SOS over at A-101', 'SOS: Medical help at A-101', 'SOS over at A-101', 'SOS: Medical help at A-101', 'SOS over at A-101'])
    expect(events('sos')).toHaveLength(10)
    expect((await there.api.care.active()).alerts).toHaveLength(1)

    w.later(2 * HOUR)
    w.pushes.length = 0
    for (let i = 0; i < 8; i++) await newcomer.api.care.raiseSos({ kind: i % 2 ? 'fire' : 'security', role: newcomer.membershipId })
    // Nor does Bala hear that the one in his society is over: his phone had not rung for it.
    expect(await buzzed()).toEqual(['Suresh', 'Suresh', 'Suresh'])
    expect((await guard.api.care.active()).alerts[0]).toMatchObject({ kind: 'fire' })
  })

  it('says nothing on the phones about the end of an alert they never rang for', async () => {
    const newcomer = await w.person('resident', soc.id, { name: 'Zoya', unitIds: [soc.units[0]!.id], status: 'pending' })
    await phone(guard)
    for (let i = 0; i < 6; i++) await newcomer.api.care.cancelSos({ alertId: (await newcomer.api.care.raiseSos({ kind: 'fire' })).id })
    await settled()
    expect(w.pushes.map((p) => p.title)).toEqual(['SOS: Fire at A-101', 'False alarm at A-101', 'SOS: Fire at A-101', 'False alarm at A-101', 'SOS: Fire at A-101', 'False alarm at A-101'])
    expect(events('sos_end')).toHaveLength(6)
  })

  it('lets staff call for help at their post, or for any flat that phones them', async () => {
    await w.db.update(schema.memberships).set({ post: 'Main gate' }).where(eq(schema.memberships.id, guard.membershipId))
    expect(await guard.api.care.raiseSos({ kind: 'security' })).toMatchObject({ unit: 'Main gate', name: 'Suresh', unitId: null })
    w.later(1000)
    const forFlat = await guard.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id })
    expect(forFlat).toMatchObject({ unit: 'A-101', name: 'A-101', raisedBy: 'Suresh' })
    expect((await inbox(meera))[0]).toMatchObject({ title: 'SOS: Medical help at A-101', body: 'A-101 needs help now. GUL Greens' })
    // A second flat phoning in is a second emergency, not a correction of the first.
    w.later(1000)
    await guard.api.care.raiseSos({ kind: 'fire', unitId: soc.units[1]!.id })
    expect((await helpdesk.api.care.active()).alerts.map((a) => [a.unit, a.kind])).toEqual([['Main gate', 'security'], ['A-101', 'medical'], ['A-102', 'fire']])
  })
})

/** People are more than one thing. An emergency does not ask which of them the app is on. */
describe('an SOS and somebody with several roles', () => {
  let other: Awaited<ReturnType<World['society']>>
  beforeEach(async () => {
    other = await w.society('NEE')
  })
  const switchTo = (p: Person, membershipId: string) => p.api.me.switchTo({ membershipId })

  it('reaches a supervisor of two societies in either of them, and lets them answer there', async () => {
    const anil = await w.person('supervisor', other.id, { name: 'Anil' })
    await w.hat(anil, 'supervisor', soc.id)
    await w.person('supervisor', other.id, { name: 'Bala' })
    const alert = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(events('sos')[0]!.to!.userIds).toContain(anil.userId)
    const [seen] = (await anil.api.care.active()).alerts
    // The same flat may be in both, so it says which society.
    expect(seen).toMatchObject({ id: alert.id, unit: 'A-101', society: 'GUL Greens', societyId: soc.id, people: [{ name: 'Meera' }, { name: 'Dev' }] })
    expect(await anil.api.care.alert({ alertId: alert.id })).toMatchObject({ id: alert.id, phone: meera.phone })
    expect(await anil.api.care.ackSos({ alertId: alert.id })).toMatchObject({ ackBy: 'Anil' })
    expect((await anil.api.care.resolveSos({ alertId: alert.id, outcome: 'Helped' })).endedByMe).toBe(true)
    // On record where it happened, for the people who look there.
    expect(await lastAudit('care.ack')).toBe('Anil answered an SOS (medical) at A-101 in 0 seconds')
    expect(await lastAudit('care.resolve')).toBe('Anil closed an SOS (medical) at A-101: Helped')
  })

  it('reaches a guard whose app is on his own flat elsewhere, and hides what guards may not see', async () => {
    const raju = await w.person('resident', other.id, { name: 'Raju', unitIds: [other.units[0]!.id] })
    await w.hat(raju, 'guard', soc.id)
    const alert = await meera.api.care.raiseSos({ kind: 'fire' })
    expect((await raju.api.care.active()).alerts.map((a) => [a.id, a.phone])).toEqual([[alert.id, meera.phone]])
    await raju.api.care.ackSos({ alertId: alert.id })
    await raju.api.care.resolveSos({ alertId: alert.id, outcome: 'Put out' })
    expect((await raju.api.care.alert({ alertId: alert.id })).phone).toBe(`${meera.phone.slice(0, 2)}xxxxxx${meera.phone.slice(8)}`)
    // As one of the committee he would see it. The guard sees least, so the other role counts.
    await w.hat(raju, 'supervisor', soc.id)
    expect((await raju.api.care.alert({ alertId: alert.id })).phone).toBe(meera.phone)
  })

  it('does not open other roles to somebody who came with a joining link', async () => {
    const anil = await w.person('supervisor', other.id, { name: 'Anil' })
    await w.hat(anil, 'supervisor', soc.id)
    const helper = await w.person('technician', other.id, { name: 'Helper' })
    await w.hat(helper, 'resident', soc.id, { unitIds: [soc.units[0]!.id], relation: 'family' })
    await w.db.update(schema.sessions).set({ viaLink: true }).where(inArray(schema.sessions.userId, [anil.userId, helper.userId]))
    const alert = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await anil.api.care.active()).alerts).toHaveLength(0)
    expect(await message(anil.api.care.alert({ alertId: alert.id }))).toBe('We could not find that alert.')
    expect(await message(anil.api.care.ackSos({ alertId: alert.id }))).toBe('We could not find that alert.')
    // His own family is another matter. Whatever he came in with, their emergency reaches him, to hear of and not to close.
    expect((await helper.api.care.mySos()).open.map((a) => a.id)).toEqual([alert.id])
    expect((await helper.api.care.alert({ alertId: alert.id })).phone).toBe(meera.phone)
    expect(await message(helper.api.care.ackSos({ alertId: alert.id }))).toBe('Your role does not allow this.')
  })

  it('goes to the place the page named, whatever the app has been put on since', async () => {
    const raju = await w.person('guard', soc.id, { name: 'Raju', post: 'Main gate' })
    const atHome = await w.hat(raju, 'resident', other.id, { unitIds: [other.units[3]!.id] })
    await w.db.update(schema.societies).set({ settings: { ...defaultSettings(), gate: { ...defaultSettings().gate, phone: '01414001234' } } }).where(eq(schema.societies.id, other.id))
    const { places } = await raju.api.care.mySos()
    expect(places).toMatchObject([
      { role: raju.membershipId, societyId: soc.id, society: 'GUL Greens', unitId: null, label: 'Main gate', job: null },
      { role: atHome, societyId: other.id, society: 'NEE Greens', unitId: other.units[3]!.id, label: other.units[3]!.label, job: null },
    ])
    // With the numbers of each place. The guard at the gate is not told to phone himself.
    expect(places.map((p) => p.lines.map((n) => n.label))).toEqual([['Police', 'Ambulance', 'Fire'], ['Main gate', 'Police', 'Ambulance', 'Fire']])
    // He is at home and has not touched the app since his shift.
    expect(await raju.api.care.raiseSos({ kind: 'medical', role: atHome, unitId: other.units[3]!.id })).toMatchObject({ societyId: other.id, society: 'NEE Greens', unit: other.units[3]!.label, name: 'Raju', own: true })
    await switchTo(raju, atHome)
    expect((await raju.api.care.mySos()).places.map((p) => p.label)).toEqual([other.units[3]!.label, 'Main gate'])
    // A role he no longer has sends it from the one that is on, instead of nowhere.
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, raju.membershipId))
    expect(await raju.api.care.raiseSos({ kind: 'medical', role: raju.membershipId })).toMatchObject({ societyId: other.id })
    expect(await message(raju.api.care.raiseSos({ kind: 'medical', role: atHome, unitId: soc.units[0]!.id }))).toBe('We could not find that flat.')
  })

  it('is one emergency: calling from another place ends the first, and the people on their way there hear it', async () => {
    const raju = await w.person('guard', soc.id, { name: 'Raju', post: 'Main gate' })
    const atHome = await w.hat(raju, 'resident', other.id, { unitIds: [other.units[0]!.id] })
    const first = await raju.api.care.raiseSos({ kind: 'medical' })
    await guard.api.care.ackSos({ alertId: first.id })
    w.later(10_000)
    const second = await raju.api.care.raiseSos({ kind: 'medical', role: atHome })
    expect(second.id).not.toBe(first.id)
    expect((await raju.api.care.mySos()).open.map((a) => a.id)).toEqual([second.id])
    expect((await guard.api.care.active()).alerts).toHaveLength(0)
    expect((await inbox(guard))[0]).toMatchObject({ kind: 'sos_over', title: 'SOS over at Main gate', body: 'They called for help again from another place.' })
    // He can take it back from either role, and everybody else finds nothing there.
    expect(await message(guard.api.care.cancelSos({ alertId: second.id }))).toBe('We could not find that alert.')
    expect((await raju.api.care.cancelSos({ alertId: second.id })).status).toBe('false_alarm')
  })

  it('takes the place from the role it was pressed in, and not from another one', async () => {
    const raju = await w.person('guard', soc.id, { name: 'Raju', post: 'Main gate' })
    const desk = await w.hat(raju, 'helpdesk', soc.id)
    const atHome = await w.hat(raju, 'resident', soc.id, { unitIds: [soc.units[3]!.id], status: 'pending' })
    const old = await w.hat(raju, 'supervisor', soc.id, { post: 'Back gate' })
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, old))
    const { places } = await raju.api.care.mySos()
    const at = (role: string) => places.find((p) => p.role === role)!
    expect([raju.membershipId, desk, atHome].map((role) => at(role).label)).toEqual(['Main gate', '', 'A-202'])
    const seen = []
    for (const p of [at(raju.membershipId), at(desk), at(atHome)]) {
      await raju.api.care.raiseSos({ kind: 'medical', role: p.role, unitId: p.unitId })
      seen.push(...(await guard.api.care.active()).alerts.map((a) => [a.unit, a.unconfirmed]))
      w.later(5000)
    }
    expect(seen).toEqual([['Main gate', false], ['GUL Greens', false], ['A-202', true]])
  })

  it('keeps what a guard passes on apart from what he calls for himself', async () => {
    await w.hat(guard, 'resident', soc.id, { unitIds: [soc.units[3]!.id] })
    const passedOn = await guard.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id })
    expect(passedOn).toMatchObject({ mine: true, own: false })
    w.later(10_000)
    const forHimself = await guard.api.care.raiseSos({ kind: 'fire', unitId: soc.units[3]!.id })
    expect(forHimself).toMatchObject({ name: 'Suresh', own: true })
    expect((await helpdesk.api.care.active()).alerts.map((a) => [a.id, a.unit, a.kind])).toEqual([[passedOn.id, 'A-101', 'medical'], [forHimself.id, soc.units[3]!.label, 'fire']])
  })
})

/** Somebody can be wrong about where they are, or only say it once help is on its way. */
describe('a place that changes', () => {
  let kavya: Person
  beforeEach(async () => {
    kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [soc.units[0]!.id, soc.units[2]!.id] })
  })

  it('is a new alert: everybody hears it, and those of the first place hear that it is over there', async () => {
    const lata = await w.person('resident', soc.id, { name: 'Lata', unitIds: [soc.units[2]!.id] })
    await phone(guard, dev, lata)
    const first = await kavya.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id })
    w.later(5000)
    await guard.api.care.ackSos({ alertId: first.id })
    w.later(5000)
    await settled()
    w.events.length = 0
    w.pushes.length = 0
    // She says only where. What is wrong she has said before.
    const second = await kavya.api.care.raiseSos({ kind: 'other', unitId: soc.units[2]!.id })
    expect(second).toMatchObject({ unit: 'A-201', kind: 'medical', status: 'active', ackBy: null, again: false })
    expect(second.id).not.toBe(first.id)
    await settled()
    expect(w.pushes.map((p) => [p.endpoint.split('/').at(-1), p.title]).sort()).toEqual([['Dev', 'SOS over at A-101'], ['Lata', 'SOS: Medical help at A-201'], ['Suresh', 'SOS over at A-101'], ['Suresh', 'SOS: Medical help at A-201']])
    expect(events('sos_end').map((e) => e.data!.id)).toEqual([first.id])
    expect(events('sos').map((e) => e.data!.id)).toEqual([second.id])
    expect((await guard.api.care.active()).alerts.map((a) => [a.id, a.status])).toEqual([[second.id, 'active']])
    // The family reads how it ended, also when they come by the message that had called them.
    expect((await inbox(dev))[0]).toMatchObject({ kind: 'sos_over', body: 'They called for help again from another place.' })
    expect(await dev.api.care.alert({ alertId: first.id })).toMatchObject({ unit: 'A-101', status: 'resolved' })
    expect((await kavya.api.care.mySos()).open.map((a) => a.id)).toEqual([second.id])
  })

  it('does not count against those on duty: that nobody had answered by then says nothing', async () => {
    await kavya.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id })
    w.later(5000)
    const { id } = await kavya.api.care.raiseSos({ kind: 'medical', unitId: soc.units[2]!.id })
    w.later(5000)
    await guard.api.care.ackSos({ alertId: id })
    expect((await guard.api.care.sosHistory({})).real).toMatchObject({ total: 2, neverAnswered: 0, medianSeconds: 5 })
  })

  it('stays where it was when they do not say', async () => {
    const { id } = await kavya.api.care.raiseSos({ kind: 'medical', unitId: soc.units[2]!.id })
    expect(await kavya.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ id, unit: 'A-201' })
  })
})

describe('something new in an alert that has been answered', () => {
  it('rings again, because an answered alert wakes nobody', async () => {
    await phone(guard)
    const first = await meera.api.care.raiseSos({ kind: 'medical' })
    await guard.api.care.ackSos({ alertId: first.id })
    w.later(5000)
    expect((await meera.api.care.raiseSos({ kind: 'other' })).id).toBe(first.id)
    const second = await meera.api.care.raiseSos({ kind: 'fire' })
    expect(second).toMatchObject({ kind: 'fire', status: 'active', unit: 'A-101' })
    expect(second.id).not.toBe(first.id)
    await settled()
    expect(w.pushes.map((p) => p.title)).toEqual(['SOS: Medical help at A-101', 'SOS: Fire at A-101'])
    expect((await guard.api.care.active()).alerts.map((a) => a.id)).toEqual([second.id])
  })
})

describe('where help comes to', () => {
  it('names every flat they live in, and none they have let', async () => {
    const owner = await w.person('resident', soc.id, { unitIds: [soc.units[3]!.id, soc.units[2]!.id, soc.units[4]!.id] })
    await w.db.update(schema.residents).set({ livesHere: false }).where(and(eq(schema.residents.userId, owner.userId), eq(schema.residents.unitId, soc.units[3]!.id)))
    expect((await owner.api.care.mySos()).places.map((p) => p.unitId).sort()).toEqual([soc.units[2]!.id, soc.units[4]!.id].sort())
  })

  it('is the society itself when there is nothing closer, and the flat they claim while the office has not answered', async () => {
    expect((await (await w.person('helpdesk', soc.id)).api.care.mySos()).places).toMatchObject([{ society: 'GUL Greens', label: '', unitId: null }])
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[3]!.id], status: 'pending' })
    expect((await newcomer.api.care.mySos()).places).toMatchObject([{ label: soc.units[3]!.label, unitId: null }])
    expect((await (await w.as((await w.person('hq', null)).token, soc.id)).care.mySos()).places).toEqual([])
  })

  it('stays what it was when they pressed, whatever the office writes down afterwards', async () => {
    const admin = await w.person('admin', soc.id, { name: 'Farah' })
    for (const answer of ['approve', 'reject'] as const) {
      const newcomer = await w.person('resident', soc.id, { name: 'Zoya', unitIds: [soc.units[3]!.id], status: 'pending' })
      const { id } = await newcomer.api.care.raiseSos({ kind: 'medical' })
      const [asked] = await w.db.select({ id: schema.residents.id }).from(schema.residents).where(eq(schema.residents.userId, newcomer.userId))
      await admin.api.people.decideRequest({ residentId: asked!.id, answer, reason: 'Not on the papers' })
      // The guard is still on the way.
      expect((await guard.api.care.active()).alerts[0]).toMatchObject({ id, unit: 'A-202', unconfirmed: true })
      await guard.api.care.resolveSos({ alertId: id, outcome: 'Helped' })
    }
    await w.db.update(schema.memberships).set({ post: 'Main gate' }).where(eq(schema.memberships.id, guard.membershipId))
    const { id } = await guard.api.care.raiseSos({ kind: 'security' })
    await guard.api.care.resolveSos({ alertId: id, outcome: 'Police came' })
    await w.db.update(schema.memberships).set({ post: 'Back gate' }).where(eq(schema.memberships.id, guard.membershipId))
    expect((await guard.api.care.sosHistory({})).items[0]).toMatchObject({ id, unit: 'Main gate' })
  })

  it('tells people where a technician is working: he has no post, and the society is large', async () => {
    const ramesh = await w.person('technician', soc.id, { name: 'Ramesh', skills: ['plumber'] })
    const { id } = await meera.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: soc.units[0]!.id })
    await helpdesk.api.tickets.assign({ ticketId: id, userId: ramesh.userId })
    expect((await ramesh.api.care.mySos()).places).toMatchObject([{ label: '', job: null }])
    await ramesh.api.tickets.act({ ticketId: id, action: 'start' })
    expect((await ramesh.api.care.mySos()).places).toMatchObject([{ label: '', job: 'A-101' }])
    await ramesh.api.care.raiseSos({ kind: 'medical' })
    expect((await guard.api.care.active()).alerts[0]).toMatchObject({ unit: 'GUL Greens', name: 'Ramesh', note: 'Job at A-101' })
    expect((await (await w.as(guard.token, undefined, 'hi')).care.active()).alerts[0]!.note).toBe('काम: A-101 में')
  })
})

describe('the family', () => {
  it('also hears it when they live somewhere else, unless the flat is let', async () => {
    const asha = await w.person('resident', soc.id, { name: 'Asha', unitIds: [soc.units[0]!.id], relation: 'family', livesHere: false })
    const alert = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await inbox(asha))[0]!.title).toBe('SOS: Medical help at A-101')
    expect((await asha.api.care.mySos()).open.map((a) => a.id)).toEqual([alert.id])
    expect((await asha.api.care.alert({ alertId: alert.id })).unit).toBe('A-101')
    await meera.api.care.cancelSos({ alertId: alert.id })

    await w.db.update(schema.residents).set({ relation: 'tenant' }).where(eq(schema.residents.userId, meera.userId))
    const tenants = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await inbox(asha)).map((n) => n.title)).toEqual(['False alarm at A-101', 'SOS: Medical help at A-101'])
    expect((await asha.api.care.mySos()).open).toHaveLength(0)
    expect(await message(asha.api.care.alert({ alertId: tenants.id }))).toBe('We could not find that alert.')
  })

  it('can open what they are told of, also before the day on which they move in', async () => {
    const ravi = await w.person('resident', soc.id, { name: 'Ravi', unitIds: [soc.units[0]!.id], relation: 'family' })
    await w.db.update(schema.residents).set({ movedInOn: '2027-01-15' }).where(eq(schema.residents.userId, ravi.userId))
    w.later(HOUR)
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await inbox(ravi))[0]!.title).toBe('SOS: Medical help at A-101')
    expect((await ravi.api.care.mySos()).open.map((a) => a.id)).toEqual([id])
    expect((await ravi.api.care.alert({ alertId: id })).unit).toBe('A-101')
    // What was before them in that flat is not theirs to read.
    const late = await w.person('resident', soc.id, { name: 'Late', unitIds: [soc.units[0]!.id], relation: 'family' })
    await w.db.update(schema.residents).set({ createdAt: new Date(w.clock.getTime() + 1000) }).where(eq(schema.residents.userId, late.userId))
    expect(await message(late.api.care.alert({ alertId: id }))).toBe('We could not find that alert.')
  })

  it('hears about it in all their homes, and looks it up in any of their roles', async () => {
    const other = await w.society('NEE')
    const asha = await w.person('technician', other.id, { name: 'Asha' })
    await w.hat(asha, 'resident', soc.id, { unitIds: [soc.units[0]!.id], relation: 'family' })
    const alert = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await asha.api.care.mySos()).open[0]).toMatchObject({ id: alert.id, society: 'GUL Greens', mine: false, told: null })
    expect((await asha.api.care.alert({ alertId: alert.id })).id).toBe(alert.id)
    expect(await message(arun.api.care.alert({ alertId: alert.id }))).toBe('We could not find that alert.')
  })
})

describe('when nobody is there', () => {
  it('says so: a society without staff in the app has nobody to tell', async () => {
    const empty = await w.society('NEE')
    const alone = await w.person('resident', empty.id, { unitIds: [empty.units[0]!.id] })
    expect((await alone.api.care.raiseSos({ kind: 'medical' })).told).toBe(0)
    expect((await alone.api.care.mySos()).open[0]!.told).toBe(0)
    await w.person('guard', empty.id)
    expect((await alone.api.care.mySos()).open[0]!.told).toBe(1)
  })

  it('says when that was only the family: they may be far away, and nobody here is on the way', async () => {
    const empty = await w.society('NEE')
    const unitIds = [empty.units[0]!.id]
    const mother = await w.person('resident', empty.id, { unitIds })
    await w.person('resident', empty.id, { unitIds, relation: 'family' })
    expect(await mother.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ told: 1, onlyFamily: true })
    expect((await mother.api.care.mySos()).open[0]).toMatchObject({ told: 1, onlyFamily: true })
    await w.person('helpdesk', empty.id)
    expect((await mother.api.care.mySos()).open[0]).toMatchObject({ told: 2, onlyFamily: false })
    expect(await meera.api.care.raiseSos({ kind: 'medical' })).toMatchObject({ onlyFamily: false })
  })

  it('tells the one who pressed who closed it, and whether that was themselves', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    await guard.api.care.resolveSos({ alertId: id, outcome: 'Pressed by a child', falseAlarm: true })
    expect((await meera.api.care.mySos()).ended).toMatchObject({ endedBy: 'Suresh', endedByMe: false, status: 'false_alarm' })
    const again = await meera.api.care.raiseSos({ kind: 'medical' })
    await meera.api.care.cancelSos({ alertId: again.id })
    expect((await meera.api.care.mySos()).ended).toMatchObject({ id: again.id, endedByMe: true })
  })
})

describe('drills', () => {
  it('are marked as drills everywhere', async () => {
    await phone(guard, meera)
    const drill = await meera.api.care.raiseSos({ kind: 'fire', drill: true })
    await guard.api.care.ackSos({ alertId: drill.id })
    w.later(MINUTE)
    await guard.api.care.resolveSos({ alertId: drill.id, outcome: 'Everyone was out in a minute' })
    await settled()
    expect(w.pushes.map((p) => p.title)).toEqual(['DRILL: Fire at A-101', 'DRILL: Help is coming', 'DRILL: SOS over at A-101'])
    expect([...events('sos'), ...events('sos_end')].map((e) => e.data!.drill)).toEqual([true, true])
    expect(await lastAudit('care.sos')).toBe('Meera raised a practice SOS (fire) at A-101')
    const history = await guard.api.care.sosHistory({})
    expect(history.drills).toMatchObject({ total: 1 })
    expect(history.real).toMatchObject({ total: 0, medianSeconds: null })
    expect((await guard.api.care.sosHistory({ only: 'real' })).items).toHaveLength(0)
    expect((await guard.api.care.sosHistory({ only: 'drills' })).items[0]).toMatchObject({ drill: true })
  })

  it('never stand in for a real alert, nor turn a real one into practice', async () => {
    const drill = await meera.api.care.raiseSos({ kind: 'fire', drill: true })
    const real = await meera.api.care.raiseSos({ kind: 'fire' })
    expect(real.id).not.toBe(drill.id)
    expect(real.drill).toBe(false)
    expect(events('sos_end')[0]!.data).toMatchObject({ id: drill.id, drill: true })
    expect(await message(meera.api.care.raiseSos({ kind: 'medical', drill: true }))).toBe('A real alert is still open. Close it first, then run the drill.')
    expect((await guard.api.care.active()).alerts.map((a) => [a.id, a.kind])).toEqual([[real.id, 'fire']])
  })

  it('stop at once when anybody in the society needs help, whoever began them', async () => {
    const drill = await helpdesk.api.care.raiseSos({ kind: 'fire', drill: true })
    await guard.api.care.ackSos({ alertId: drill.id })
    w.later(20_000)
    const real = await arun.api.care.raiseSos({ kind: 'medical' })
    // There is one alert to look at, and it is the real one.
    expect((await guard.api.care.active()).alerts.map((a) => a.id)).toEqual([real.id])
    expect(events('sos_end').map((e) => e.data!.id)).toEqual([drill.id])
    expect((await helpdesk.api.care.mySos()).ended).toMatchObject({ id: drill.id, outcome: 'The drill stopped because a real alert was raised.' })
    // And nobody begins to practise while somebody waits for help, not in the next block either.
    expect(await message(helpdesk.api.care.raiseSos({ kind: 'fire', drill: true }))).toBe('A real alert is still open. Close it first, then run the drill.')
    await guard.api.care.resolveSos({ alertId: real.id, outcome: 'Taken to hospital' })
    expect((await helpdesk.api.care.raiseSos({ kind: 'fire', drill: true })).drill).toBe(true)
  })
})

describe('two things in the same moment', () => {
  it('a press is never lost in an alert that is just being closed', async () => {
    for (let i = 0; i < 12; i++) {
      const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
      w.later(2 * MINUTE)
      w.events.length = 0
      const [pressed] = await Promise.all([meera.api.care.raiseSos({ kind: 'fire' }), guard.api.care.resolveSos({ alertId: id, outcome: 'Helped' })])
      // Closed for what came before the press: then it is a new call. Or what was pressed had already rung when he closed it.
      const open = (await guard.api.care.active()).alerts.map((a) => a.id)
      if (pressed.id === id) expect(events('sos')[0]!.data).toMatchObject({ id, kind: 'fire' })
      else expect(open).toEqual([pressed.id])
      for (const alertId of open) await guard.api.care.resolveSos({ alertId, outcome: 'Helped' })
    }
  })

  it('a drill and a real alert never stand side by side', async () => {
    for (let i = 0; i < 12; i++) {
      await Promise.allSettled([helpdesk.api.care.raiseSos({ kind: 'fire', drill: true }), arun.api.care.raiseSos({ kind: 'medical' })])
      const open = (await guard.api.care.active()).alerts
      expect(open.map((a) => a.drill)).toEqual([false])
      await guard.api.care.resolveSos({ alertId: open[0]!.id, outcome: 'Helped' })
    }
  })
})

describe('answering an SOS', () => {
  it('tells the caller and the family who is coming, and how fast', async () => {
    await phone(meera, dev)
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    w.pushes.length = 0
    w.later(42_000)
    expect(await guard.api.care.ackSos({ alertId: id })).toMatchObject({ status: 'acknowledged', ackBy: 'Suresh', respondSeconds: 42 })
    expect(await buzzed()).toEqual(['Dev', 'Meera'])
    expect((await inbox(meera))[0]).toMatchObject({ kind: 'sos_ack', title: 'Help is coming', body: 'Suresh has seen your alert and is on it.' })
    expect((await meera.api.care.mySos()).open[0]).toMatchObject({ ackBy: 'Suresh', ackPhone: guard.phone })
    expect(await lastAudit('care.ack')).toBe('Suresh answered an SOS (medical) at A-101 in 42 seconds')
  })

  it('names one person when two answer together', async () => {
    const other = await w.person('guard', soc.id, { name: 'Mahesh' })
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    const results = await Promise.allSettled([guard.api.care.ackSos({ alertId: id }), other.api.care.ackSos({ alertId: id })])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    const winner = (await meera.api.care.mySos()).open[0]!.ackBy
    const loser = winner === 'Suresh' ? other : guard
    expect(await message(loser.api.care.ackSos({ alertId: id }))).toBe(`${winner} is already on the way.`)
    // Tapping twice is not an error.
    expect((await (winner === 'Suresh' ? guard : other).api.care.ackSos({ alertId: id })).ackBy).toBe(winner)
    expect(await inbox(meera)).toHaveLength(1)
  })

  it('asks everybody again when whoever said that they go cannot', async () => {
    await phone(meera, dev, guard, helpdesk)
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(10_000)
    await guard.api.care.ackSos({ alertId: id })
    w.later(30_000)
    w.pushes.length = 0
    w.events.length = 0
    expect(await guard.api.care.handBackSos({ alertId: id })).toMatchObject({ id, status: 'active', ackBy: null, ackAt: null, respondSeconds: null })
    // The one in trouble reads who it is that does not come. It rings for all the others, and not for him.
    expect(await buzzed()).toEqual(['Dev', 'Meera', 'Pooja'])
    expect(events('sos')[0]!.data).toMatchObject({ id, unit: 'A-101' })
    expect((await inbox(meera))[0]).toMatchObject({ kind: 'sos_back', title: 'Suresh cannot come', body: 'Everyone has been alerted again. Please phone for help as well.', link: `/sos/${id}` })
    expect((await meera.api.care.mySos()).open[0]).toMatchObject({ id, status: 'active', told: 3, backBy: 'Suresh' })
    expect(await lastAudit('care.back')).toBe('Suresh could not go to an SOS (medical) at A-101 after all, and everyone was alerted again')

    // Saying it twice rings nobody a second time, and the phones go on with the next round as if he had never answered.
    w.pushes.length = 0
    expect((await guard.api.care.handBackSos({ alertId: id })).status).toBe('active')
    expect(await buzzed()).toEqual([])
    w.later(MINUTE)
    // Alerts that other tests have left open ring in this round as well.
    await w.db.update(schema.sosAlerts).set({ status: 'resolved' }).where(ne(schema.sosAlerts.id, id))
    await careJobs.find((j) => j.name === 'care.sos')!.run(w.services)
    expect(await buzzed()).toEqual(['Dev', 'Pooja', 'Suresh'])

    // What she has waited runs from her press. And only the one who goes can say that they do not.
    expect(await helpdesk.api.care.ackSos({ alertId: id })).toMatchObject({ ackBy: 'Pooja', respondSeconds: 100, backBy: 'Suresh' })
    expect(await guard.api.care.handBackSos({ alertId: id })).toMatchObject({ status: 'acknowledged', ackBy: 'Pooja' })
    await helpdesk.api.care.resolveSos({ alertId: id, outcome: 'Helped' })
    expect(await message(helpdesk.api.care.handBackSos({ alertId: id }))).toBe('This alert is already over.')
    expect(await message(dev.api.care.handBackSos({ alertId: id }))).toBe('Your role does not allow this.')
  })

  it('ends with what happened, once, and tells everyone who was alarmed', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(20_000)
    await guard.api.care.ackSos({ alertId: id })
    expect(await message(guard.api.care.resolveSos({ alertId: id, outcome: '  ' }))).toContain('Enter what happened.')
    w.later(9 * MINUTE)
    const both = await Promise.allSettled([guard.api.care.resolveSos({ alertId: id, outcome: 'Taken to hospital by ambulance' }), helpdesk.api.care.resolveSos({ alertId: id, outcome: 'Taken to hospital by ambulance' })])
    expect(both.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    expect(events('sos_end')).toHaveLength(1)
    const mine = await meera.api.care.mySos()
    expect(mine.open).toHaveLength(0)
    expect(mine.ended).toMatchObject({ status: 'resolved', outcome: 'Taken to hospital by ambulance', respondSeconds: 20, endSeconds: 560 })
    expect((await inbox(dev))[0]).toMatchObject({ kind: 'sos_over', title: 'SOS over at A-101', body: 'Taken to hospital by ambulance' })
    expect(await message(guard.api.care.ackSos({ alertId: id }))).toBe('This alert is already over.')
    w.later(16 * MINUTE)
    expect((await meera.api.care.mySos()).ended).toBeNull()
  })

  it('counts closing an unanswered alert as the first answer it got', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'other' })
    w.later(5 * MINUTE)
    expect(await guard.api.care.resolveSos({ alertId: id, outcome: 'Pressed by a child', falseAlarm: true })).toMatchObject({ status: 'false_alarm', ackBy: 'Suresh', respondSeconds: 300 })
    expect((await inbox(meera))[0]!.title).toBe('False alarm at A-101')
  })

  it('can be taken back only by the caller and only in the first minute', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(await message(dev.api.care.cancelSos({ alertId: id }))).toBe('We could not find that alert.')
    w.later(50_000)
    expect(await meera.api.care.cancelSos({ alertId: id })).toMatchObject({ status: 'false_alarm', endedBy: 'Meera' })
    expect(events('sos_end')).toHaveLength(1)
    expect((await inbox(guard))[0]).toMatchObject({ title: 'False alarm at A-101', body: 'Cancelled by the person who raised it.' })
    expect(await message(meera.api.care.cancelSos({ alertId: id }))).toBe('Meera has already closed this alert.')

    const second = await meera.api.care.raiseSos({ kind: 'medical' })
    expect(second.id).not.toBe(id)
    w.later(61_000)
    expect(await message(meera.api.care.cancelSos({ alertId: second.id }))).toContain('only be cancelled in the first minute')
    expect((await guard.api.care.active()).alerts).toHaveLength(1)
  })

  it('shows responders who lives there, and gives guards a number to ring only while it is real and still open', async () => {
    await w.db.update(schema.units).set({ homePhone: '9811100011' }).where(eq(schema.units.id, soc.units[0]!.id))
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    const masked = `${meera.phone.slice(0, 2)}xxxxxx${meera.phone.slice(8)}`
    const [seen] = (await guard.api.care.active()).alerts
    expect(seen).toMatchObject({ phone: meera.phone, homePhone: '9811100011' })
    expect(seen!.people.map((p) => [p.name, p.phone])).toEqual([['Meera', meera.phone], ['Dev', dev.phone]])
    await helpdesk.api.care.ackSos({ alertId: id })
    expect((await guard.api.care.active()).alerts[0]!.ackPhone).toBe(helpdesk.phone)
    // Once it is over, neither the person's number nor the one in the flat is a guard's to read.
    const over = { phone: masked, homePhone: '98xxxxxx11' }
    expect(await guard.api.care.resolveSos({ alertId: id, outcome: 'Taken to hospital' })).toMatchObject(over)
    expect((await guard.api.care.sosHistory({})).items[0]).toMatchObject(over)
    expect((await helpdesk.api.care.sosHistory({})).items[0]).toMatchObject({ phone: meera.phone, homePhone: '9811100011' })
    await meera.api.care.raiseSos({ kind: 'medical', drill: true })
    const [drill] = (await guard.api.care.active()).alerts
    expect(drill).toMatchObject({ drill: true, phone: masked })
    expect(drill!.people.map((p) => p.phone)).toEqual([masked, `${dev.phone.slice(0, 2)}xxxxxx${dev.phone.slice(8)}`])
  })

  it('puts unanswered alerts first', async () => {
    const first = await meera.api.care.raiseSos({ kind: 'medical' })
    w.later(5_000)
    const second = await arun.api.care.raiseSos({ kind: 'lift' })
    await guard.api.care.ackSos({ alertId: first.id })
    expect((await guard.api.care.active()).alerts.map((a) => a.id)).toEqual([second.id, first.id])
  })

  it('measures response times over a period', async () => {
    for (const seconds of [10, 30, 200]) {
      const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
      w.later(seconds * 1000)
      await guard.api.care.ackSos({ alertId: id })
      await guard.api.care.resolveSos({ alertId: id, outcome: 'Helped' })
    }
    w.later(DAY)
    const { id } = await arun.api.care.raiseSos({ kind: 'other' })
    await arun.api.care.cancelSos({ alertId: id })
    expect((await guard.api.care.sosHistory({})).real).toMatchObject({ total: 4, falseAlarms: 1, neverAnswered: 0, medianSeconds: 30, slowestSeconds: 200 })
    expect(await guard.api.care.sosHistory({ from: '2026-12-31', to: '2026-12-31' })).toMatchObject({ more: false, real: { total: 1, medianSeconds: null }, items: [{ unit: 'A-102', status: 'false_alarm' }] })
    expect((await guard.api.care.sosHistory({ before: w.clock })).items).toHaveLength(3)
  })
})

describe('who may do what', () => {
  it('keeps the response desk to those who respond', async () => {
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    const plumber = await w.person('technician', soc.id)
    for (const p of [plumber, meera]) {
      expect(await message(p.api.care.active())).toBe('Your role does not allow this.')
      expect(await message(p.api.care.ackSos({ alertId: id }))).toBe('Your role does not allow this.')
      expect(await message(p.api.care.resolveSos({ alertId: id, outcome: 'Fine' }))).toBe('Your role does not allow this.')
      expect(await message(p.api.care.sosHistory({}))).toBe('Your role does not allow this.')
      expect(await message(p.api.care.board())).toBe('Your role does not allow this.')
    }
    expect(await message(guard.api.care.board())).toBe('Your role does not allow this.')
    expect(await message((await w.as(null)).care.raiseSos({ kind: 'medical' }))).toBe('Please sign in again.')
  })

  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const outsider = await w.person('guard', other.id)
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    expect((await outsider.api.care.active()).alerts).toHaveLength(0)
    expect((await outsider.api.care.sosHistory({})).items).toHaveLength(0)
    expect(await message(outsider.api.care.ackSos({ alertId: id }))).toBe('We could not find that alert.')
    expect(await message(outsider.api.care.resolveSos({ alertId: id, outcome: 'Fine' }))).toBe('We could not find that alert.')
    expect(await message(outsider.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id }))).toBe('We could not find that flat.')
    expect((await guard.api.care.active()).alerts[0]!.status).toBe('active')
  })

  it('lets head office answer in one society, but not press the button', async () => {
    const hq = await w.person('hq', null, { name: 'Arjun' })
    const { id } = await meera.api.care.raiseSos({ kind: 'medical' })
    const inside = await w.as(hq.token, soc.id)
    expect((await inside.care.ackSos({ alertId: id })).ackBy).toBe('Arjun')
    expect(await message(inside.care.raiseSos({ kind: 'medical' }))).toBe('Your role does not allow this.')
    expect(await message(hq.api.care.active())).toBe('Choose a society first.')
  })
})

const wellbeing = (s: SocietySettings) => void (s.features.wellbeing = true)

describe('the morning check-in', () => {
  let home: Awaited<ReturnType<World['society']>>
  let desk: Person
  let kamla: Person
  let kamlaId: string

  beforeEach(async () => {
    home = await w.society('UTS', wellbeing)
    desk = await w.person('helpdesk', home.id, { name: 'Pooja' })
    kamla = await w.person('resident', home.id, { name: 'Kamla', unitIds: [home.units[0]!.id] })
    await w.person('resident', home.id, { name: 'Ravi', unitIds: [home.units[1]!.id] })
    kamlaId = (await w.db.update(schema.residents).set({ senior: true }).where(eq(schema.residents.userId, kamla.userId)).returning({ id: schema.residents.id }))[0]!.id
    w.events.length = 0
  })

  it('takes one tap a day, and the board follows', async () => {
    expect(await kamla.api.care.myCheckIn()).toMatchObject({ on: true, day: '2026-12-30', dueBy: new Date('2026-12-30T05:00:00Z'), done: null })
    expect(await desk.api.care.board()).toMatchObject({ on: true, counts: { total: 1, waiting: 1, done: 0 }, waiting: [{ residentId: kamlaId, name: 'Kamla', unit: 'A-101', phone: kamla.phone, lastDay: null }] })
    expect((await kamla.api.care.checkIn()).done).toEqual({ at: w.clock, via: 'app', by: null })
    await kamla.api.care.checkIn()
    expect(events('refresh')[0]!.to).toEqual({ roles: ['helpdesk', 'admin', 'hq'], userIds: [kamla.userId] })
    expect(await desk.api.care.board()).toMatchObject({ counts: { waiting: 0, done: 1 }, done: [{ name: 'Kamla', via: 'app', by: null, at: w.clock }] })

    w.later(DAY)
    const next = await kamla.api.care.myCheckIn()
    expect(next.done).toBeNull()
    expect(next.week.map((d) => d.done)).toEqual([false, false, false, false, false, true, false])
    expect((await desk.api.care.board()).waiting[0]).toMatchObject({ lastDay: '2026-12-30' })
  })

  it('is only for seniors who live here, where the society uses it', async () => {
    expect(await message(meera.api.care.checkIn())).toBe('This society does not use the morning check-in.')
    expect((await helpdesk.api.care.board())).toMatchObject({ on: false, waiting: [], done: [] })
    const younger = await w.person('resident', home.id, { unitIds: [home.units[2]!.id] })
    expect(await younger.api.care.myCheckIn()).toMatchObject({ on: false })
    expect(await message(younger.api.care.checkIn())).toContain('for senior residents')
    expect(await message(desk.api.care.checkIn())).toContain('for senior residents')
    await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.id, kamlaId))
    expect((await desk.api.care.board()).counts.total).toBe(0)
  })

  it('lets the office mark someone fine after a call, and says who did', async () => {
    expect(await desk.api.care.markOk({ residentId: kamlaId, via: 'call', note: 'At her daughter’s' })).toEqual({ ok: true, already: false })
    expect((await desk.api.care.board()).done[0]).toMatchObject({ via: 'call', by: 'Pooja', note: 'At her daughter’s' })
    expect((await kamla.api.care.myCheckIn()).done).toMatchObject({ via: 'call', by: 'Pooja' })
    expect(await desk.api.care.markOk({ residentId: kamlaId, via: 'visit' })).toEqual({ ok: true, already: true })
    expect(await message(helpdesk.api.care.markOk({ residentId: kamlaId, via: 'call' }))).toBe('We could not find that resident.')
    expect(await message(kamla.api.care.markOk({ residentId: kamlaId, via: 'call' }))).toBe('Your role does not allow this.')
  })
})

describe('background jobs', () => {
  it('keeps ringing until someone answers, closes what was forgotten, and calls out a quiet morning', async () => {
    w = await World.create({ fresh: true })
    await w.db.insert(schema.orgs).values({ id: (w.orgId = 'org_t'), name: 'T' })
    const run = (name: string) => runDueJobs(w.services, careJobs.filter((j) => j.name === name))
    soc = await w.society('UTS', wellbeing)
    guard = await w.person('guard', soc.id, { name: 'Suresh' })
    const admin = await w.person('admin', soc.id, { name: 'Farah' })
    const kamla = await w.person('resident', soc.id, { name: 'Kamla', unitIds: [soc.units[0]!.id] })
    const om = await w.person('resident', soc.id, { name: 'Om', unitIds: [soc.units[1]!.id] })
    await w.db.update(schema.residents).set({ senior: true })
    await phone(guard, admin)

    // Nobody has checked in at half past ten. There is no helpdesk here, so the admin hears of it, once.
    w.later(-MINUTE)
    await run('care.morning')
    expect(await buzzed()).toEqual([])
    w.later(MINUTE)
    await om.api.care.checkIn()
    await run('care.morning')
    await run('care.morning')
    expect(await buzzed()).toEqual(['Farah'])
    expect((await inbox(admin))[0]).toMatchObject({ title: '1 resident has not checked in', link: '/wellbeing', data: { residents: [{ name: 'Kamla', unit: 'A-101' }] } })
    const desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
    w.later(DAY)
    await kamla.api.care.checkIn()
    await run('care.morning')
    expect((await inbox(desk))[0]!.title).toBe('1 resident has not checked in')
    expect(await inbox(admin)).toHaveLength(1)
    w.later(DAY)
    await kamla.api.care.checkIn()
    await om.api.care.checkIn()
    await run('care.morning')
    expect(await inbox(desk)).toHaveLength(1)

    // An alert rings again every minute until somebody answers.
    w.pushes.length = 0
    const { id } = await kamla.api.care.raiseSos({ kind: 'medical' })
    await run('care.sos')
    expect((await buzzed()).filter((n) => n === 'Suresh')).toHaveLength(1)
    w.later(61_000)
    await run('care.sos')
    expect((await buzzed()).filter((n) => n === 'Suresh')).toHaveLength(2)
    await guard.api.care.ackSos({ alertId: id })
    w.later(61_000)
    await run('care.sos')
    expect((await buzzed()).filter((n) => n === 'Suresh')).toHaveLength(2)

    // Nobody closes it.
    w.later(6 * HOUR)
    await run('care.sos')
    expect((await guard.api.care.active()).alerts).toHaveLength(0)
    expect((await guard.api.care.sosHistory({})).items[0]).toMatchObject({ status: 'resolved', endedBy: null, outcome: 'Nobody wrote down how this ended.' })
    await kamla.api.care.raiseSos({ kind: 'medical' })
    w.later(7 * HOUR)
    await run('care.sos')
    expect(await guard.api.care.sosHistory({})).toMatchObject({ real: { total: 2, neverAnswered: 1 }, items: [{ outcome: 'Nobody answered this alert.', respondSeconds: null }, {}] })
  })
})
