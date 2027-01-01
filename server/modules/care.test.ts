import { and, desc, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { MUTABLE_TOPICS, type SocietySettings } from '@shared/settings'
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

    const [live] = events('sos')
    expect(live!.data).toEqual({ id: alert.id, kind: 'medical', unit: 'A-101', name: 'Meera', drill: false })
    expect(live!.to!.roles).toEqual(['guard', 'supervisor', 'helpdesk', 'admin'])
    expect(live!.to!.userIds!.sort()).toEqual([meera.userId, dev.userId].sort())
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
    expect((await inbox(guard))[0]).toMatchObject({ title: 'SOS: Security at A-101', body: 'Zoya needs help now.' })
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

  it('lets staff call for help at their post, or for any flat that phones them', async () => {
    await w.db.update(schema.memberships).set({ post: 'Main gate' }).where(eq(schema.memberships.id, guard.membershipId))
    expect(await guard.api.care.raiseSos({ kind: 'security' })).toMatchObject({ unit: 'Main gate', name: 'Suresh', unitId: null })
    w.later(1000)
    const forFlat = await guard.api.care.raiseSos({ kind: 'medical', unitId: soc.units[0]!.id })
    expect(forFlat).toMatchObject({ unit: 'A-101', name: 'A-101', raisedBy: 'Suresh' })
    expect((await inbox(meera))[0]).toMatchObject({ title: 'SOS: Medical help at A-101', body: 'A-101 needs help now.' })
    // A second flat phoning in is a second emergency, not a correction of the first.
    w.later(1000)
    await guard.api.care.raiseSos({ kind: 'fire', unitId: soc.units[1]!.id })
    expect((await helpdesk.api.care.active()).alerts.map((a) => [a.unit, a.kind])).toEqual([['Main gate', 'security'], ['A-101', 'medical'], ['A-102', 'fire']])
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
    expect(await meera.api.care.raiseSos({ kind: 'medical', drill: true })).toMatchObject({ id: real.id, kind: 'fire', drill: false })
    expect((await guard.api.care.active()).alerts).toHaveLength(1)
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
