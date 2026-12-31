import { and, eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { currentDuty, dayStatus, dutyState, fmtMetres, fmtSpan, isRealDay, metresBetween, minutesLate, shiftSpan, weekOf, type Duty } from '@shared/duty'
import { newId } from '@shared/ids'
import type { StaffRole } from '@shared/roles'
import { atTime, DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { runDueJobs } from '../core/jobs'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { teamJobs } from './team'

type Person = Awaited<ReturnType<World['person']>>
const GATE = { lat: 26.9124, lng: 75.7873 }
const WED = '2026-12-30'
const THU = '2026-12-31'
const FRI = '2027-01-01'

let w: World
let soc: Awaited<ReturnType<World['society']>>
let admin: Person
let anil: Person
let ramesh: Person
let suresh: Person
let meera: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  anil = await w.person('supervisor', soc.id, { name: 'Anil' })
  ramesh = await w.person('technician', soc.id, { name: 'Ramesh', skills: ['plumber'] })
  suresh = await w.person('guard', soc.id, { name: 'Suresh' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  // They have worked here for a while.
  await w.db.update(schema.memberships).set({ createdAt: atTime('2026-11-02', '09:00') })
  w.events.length = 0
})

const at = (day: string, time: string) => (w.clock = atTime(day, time))
const usualShift = (p: Person, shift: 'A' | 'B' | 'C' | 'G') => w.db.update(schema.memberships).set({ shift }).where(eq(schema.memberships.id, p.membershipId))
let number = 0
const giveJob = async (p: Person, over: Partial<typeof schema.tickets.$inferInsert> = {}) => {
  const id = newId('tkt')
  await w.db.insert(schema.tickets).values({
    id, societyId: soc.id, number: ++number, unitId: soc.units[0]!.id, category: 'plumbing', sub: 'leak', title: 'Leaking tap', status: 'assigned', assigneeId: p.userId, raisedBy: meera.userId,
    respondBy: w.clock, resolveBy: new Date(w.clock.getTime() + DAY), closeCode: '1234', createdAt: w.clock, updatedAt: w.clock, ...over,
  })
  return id
}
const jobRow = async (id: string) => (await w.db.select().from(schema.tickets).where(eq(schema.tickets.id, id)))[0]!
const rowOf = async (p: Person) => (await admin.api.team.staff()).items.find((s) => s.userId === p.userId)!
/** Every one of these must be refused. Awaited together, so none is left hanging. */
const refusals = async (...calls: Promise<unknown>[]) => [...new Set(await Promise.all(calls.map(message)))]
const inbox = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.title)

describe('the duty clock', () => {
  const duty = (over: Partial<Duty> = {}): Duty => ({ day: WED, shift: 'C', usual: 'C', rostered: false, status: null, inAt: null, outAt: null, ...over })
  const next = (over: Partial<Duty> = {}) => duty({ day: THU, ...over })

  it('gives a night to the day it starts on', () => {
    expect(shiftSpan(WED, 'C')).toEqual({ from: atTime(WED, '22:00'), to: atTime(THU, '06:00') })
    expect(shiftSpan(WED, 'A')).toEqual({ from: atTime(WED, '06:00'), to: atTime(WED, '14:00') })
    const working = duty({ inAt: atTime(WED, '21:55'), status: 'present' })
    expect(currentDuty(atTime(THU, '06:05'), working, next()).day).toBe(WED)
    expect(currentDuty(atTime(THU, '00:30'), duty(), next()).day).toBe(WED)
    expect(currentDuty(atTime(THU, '06:05'), duty(), next()).day).toBe(THU)
  })
  it('moves on when the next shift is about to start or a punch-out was forgotten', () => {
    expect(currentDuty(atTime(THU, '05:40'), duty(), next({ shift: 'A' })).day).toBe(THU)
    expect(currentDuty(atTime(THU, '05:40'), duty(), next({ shift: 'OFF' })).day).toBe(WED)
    const forgot = duty({ shift: 'G', usual: 'G', inAt: atTime(WED, '09:00'), status: 'present' })
    expect(currentDuty(atTime(THU, '09:05'), forgot, next({ shift: 'G' })).day).toBe(THU)
    const lateFinish = duty({ shift: 'B', usual: 'B', inAt: atTime(WED, '14:00'), status: 'present' })
    expect(currentDuty(atTime(THU, '00:30'), lateFinish, next({ shift: 'B' })).day).toBe(WED)
  })
  it('allows fifteen minutes, by the clock on the wall', () => {
    const g = duty({ shift: 'G' })
    expect(minutesLate(g, atTime(WED, '08:50'))).toBe(0)
    expect(minutesLate(g, new Date(atTime(WED, '09:15').getTime() + 59_000))).toBe(0)
    expect(minutesLate(g, atTime(WED, '09:16'))).toBe(16)
    expect(minutesLate(duty({ shift: 'OFF' }), atTime(WED, '15:00'))).toBe(0)
  })
  it('says where someone is in their day', () => {
    const g = duty({ shift: 'G' })
    expect(dutyState(g, atTime(WED, '08:00'))).toBe('expected')
    expect(dutyState(g, atTime(WED, '10:00'))).toBe('missing')
    expect(dutyState({ ...g, status: 'present', inAt: atTime(WED, '09:00') }, atTime(WED, '10:00'))).toBe('on_duty')
    expect(dutyState({ ...g, status: 'present', inAt: atTime(WED, '09:00'), outAt: atTime(WED, '18:00') }, atTime(WED, '19:00'))).toBe('finished')
    expect(dutyState({ ...g, shift: 'OFF' }, atTime(WED, '10:00'))).toBe('week_off')
    expect(dutyState({ ...g, status: 'leave' }, atTime(WED, '10:00'))).toBe('leave')
  })
  it('calls nobody absent on a guess', () => {
    const g = duty({ shift: 'G' })
    expect(dayStatus(g, atTime(THU, '10:00'))).toBeNull()
    expect(dayStatus({ ...g, rostered: true }, atTime(WED, '17:00'))).toBeNull()
    expect(dayStatus({ ...g, rostered: true }, atTime(WED, '18:00'))).toBe('absent')
    expect(dayStatus({ ...g, rostered: true, shift: 'OFF' }, atTime(WED, '08:00'))).toBe('week_off')
  })
  it('measures distance, weeks and days', () => {
    expect(metresBetween({ lat: 0, lng: 0 }, { lat: 0.01, lng: 0 })).toBe(1112)
    expect(metresBetween({ lat: 26.9124, lng: 75.7873 }, { lat: 28.6139, lng: 77.209 }) / 1000).toBeCloseTo(236, -1)
    expect([fmtMetres(240), fmtMetres(2449), fmtMetres(5000)]).toEqual(['240 m', '2.4 km', '5 km'])
    expect(weekOf('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', WED, THU, '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(weekOf('2026-12-28')[0]).toBe('2026-12-28')
    expect(fmtSpan(THU, '2027-01-02')).toBe('Thu, 31 Dec to Sat, 2 Jan')
    expect([isRealDay(WED), isRealDay('2026-02-31'), isRealDay('2026-13-01')]).toEqual([true, false, false])
  })
})

describe('joining the team', () => {
  const sunil = { name: 'Sunil Verma', phone: '9811200001', role: 'technician' as StaffRole, skills: ['electrician' as const] }

  it('adds a new person with a link that signs them in once', async () => {
    const made = await admin.api.team.invite({ ...sunil, title: 'Electrician', shift: 'A' })
    expect(made).toMatchObject({ name: 'Sunil Verma', phone: '9811200001', expiresAt: new Date(w.clock.getTime() + 7 * DAY) })
    const find = async () => (await admin.api.team.staff()).items.find((p) => p.userId === made.userId)
    expect(await find()).toMatchObject({ id: made.id, role: 'technician', title: 'Electrician', skills: ['electrician'], shift: 'A', joined: false, openJobs: 0, rating: null })
    const { token } = await (await w.as(null)).auth.acceptInvite({ token: made.token! })
    expect((await (await w.as(token)).me.get()).active).toMatchObject({ role: 'technician', title: 'Electrician' })
    expect((await find())!.joined).toBe(true)
    expect(await message((await w.as(null)).auth.acceptInvite({ token: made.token! }))).toContain('already been used')
  })

  it('reuses the person who has that number and keeps the name they chose', async () => {
    const made = await admin.api.team.invite({ name: 'Mira K', phone: `+91 ${meera.phone}`, role: 'helpdesk' })
    expect(made).toMatchObject({ userId: meera.userId, name: 'Meera' })
    expect((await meera.api.me.get()).hats.map((h) => h.role).sort()).toEqual(['helpdesk', 'resident'])
    expect(await message(admin.api.team.invite({ name: 'Ramesh', phone: ramesh.phone, role: 'technician', skills: ['plumber'] }))).toBe('Ramesh is already on the team as Maintenance crew.')
  })

  it('names a number that signed in before anyone added it', async () => {
    await w.db.insert(schema.users).values({ id: newId('usr'), phone: '9811200002', name: '' })
    expect((await admin.api.team.invite({ name: 'Gopal', phone: '9811200002', role: 'guard' })).name).toBe('Gopal')
  })

  it('takes a suspended person back with their new details', async () => {
    await admin.api.team.suspend({ id: ramesh.membershipId })
    const back = await admin.api.team.invite({ name: 'Ramesh', phone: ramesh.phone, role: 'technician', skills: ['lift'], shift: 'B' })
    expect(back.id).toBe(ramesh.membershipId)
    expect(await rowOf(ramesh)).toMatchObject({ status: 'active', skills: ['lift'], shift: 'B' })
  })

  it('never hands out a key to someone’s other roles', async () => {
    const other = await w.society('NEE')
    const hq = await w.person('hq', null, { name: 'Arjun' })
    const guard = await w.person('guard', other.id, { name: 'Kishan' })
    for (const p of [hq, guard]) {
      const made = await admin.api.team.invite({ name: 'Anyone', phone: p.phone, role: 'guard' })
      expect(made).toMatchObject({ userId: p.userId, token: null, expiresAt: null })
      expect(await inbox(p)).toEqual(['You have a new role at GUL Greens'])
      expect(await message(admin.api.team.reinvite({ id: made.id }))).toContain('also has a role elsewhere')
      expect(await message(admin.api.team.update({ id: made.id, phone: '9811200003' }))).toContain('only they can change their name or number')
      expect(await message(admin.api.team.update({ id: made.id, name: 'Someone Else' }))).toContain('only they can change their name or number')
      await admin.api.team.update({ id: made.id, post: 'Tower B' })
    }
    // Head office runs both societies, so it may.
    const inSociety = await w.as(hq.token, soc.id)
    const kishan = (await inSociety.team.staff()).items.find((p) => p.userId === guard.userId)!
    expect((await inSociety.team.reinvite({ id: kishan.id })).token).toHaveLength(32)
  })

  it('replaces a lost link, and lets links run out', async () => {
    const first = await admin.api.team.invite({ ...sunil, phone: '9811200004' })
    const second = await admin.api.team.reinvite({ id: first.id })
    const anyone = await w.as(null)
    expect((await anyone.auth.invite({ token: second.token })).state).toBe('open')
    expect(await message(anyone.auth.acceptInvite({ token: first.token! }))).toContain('has expired')
    w.later(7 * DAY + MINUTE)
    expect(await message(anyone.auth.acceptInvite({ token: second.token }))).toContain('has expired')
  })

  it('asks for a skill, because jobs are matched by skill', async () => {
    expect(await message(admin.api.team.invite({ ...sunil, skills: [] }))).toContain('Choose at least one skill')
    expect(await message(admin.api.team.update({ id: ramesh.membershipId, skills: [] }))).toContain('Choose at least one skill')
  })
})

describe('changing someone’s details', () => {
  it('updates role, shift, post and number, and records it in words', async () => {
    await admin.api.team.update({ id: suresh.membershipId, title: 'Head guard', shift: 'B', post: 'Main gate', phone: '98112 00005' })
    expect(await rowOf(suresh)).toMatchObject({ title: 'Head guard', shift: 'B', post: 'Main gate', phone: '9811200005' })
    const [entry] = await w.db.select().from(schema.auditLog).where(and(eq(schema.auditLog.action, 'staff.update'), eq(schema.auditLog.entityId, suresh.membershipId)))
    expect(entry!.summary).toBe('Farah changed Suresh: number to 98xxxxxx05; title to Head guard; shift to Evening; post to Main gate')
    expect(await message(admin.api.team.update({ id: suresh.membershipId, phone: ramesh.phone }))).toBe('That number already belongs to someone else.')
  })
  it('shuts out whoever had the wrong number, once the right one is entered', async () => {
    w.platform.revealCodes = true
    const anyone = await w.as(null)
    const made = await admin.api.team.invite({ name: 'Gopal', phone: '9811200006', role: 'guard' })
    const { shown } = await anyone.auth.requestCode({ phone: '9811200006' })
    const stranger = await w.as((await anyone.auth.verifyCode({ phone: '9811200006', code: shown! })).token)
    await stranger.auth.setPin({ pin: '4826' })
    await stranger.me.subscribePush({ endpoint: 'https://push.example/stranger', p256dh: 'k', auth: 'a' })
    // Anything but the number leaves people signed in.
    await admin.api.team.update({ id: made.id, post: 'Main gate' })
    expect((await stranger.gate.board()).waiting).toEqual([])
    await admin.api.team.update({ id: made.id, phone: '9811200007' })
    expect(await message(stranger.gate.board())).toBe('Please sign in again.')
    expect(await message(anyone.auth.pinLogin({ phone: '9811200007', pin: '4826' }))).toContain('do not match')
    expect(await message(anyone.auth.acceptInvite({ token: made.token! }))).toContain('already been used or has expired')
    expect(await w.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, made.userId))).toEqual([])
    // Somebody who changes their own number has shown who they are.
    await admin.api.team.update({ id: admin.membershipId, phone: '9811200008' })
    expect((await admin.api.me.get()).user.phone).toBe('9811200008')
  })
  it('gives back jobs when the new role does not do them', async () => {
    const job = await giveJob(ramesh)
    expect(await admin.api.team.update({ id: ramesh.membershipId, role: 'supervisor' })).toEqual({ jobsReturned: 0 })
    expect(await admin.api.team.update({ id: ramesh.membershipId, role: 'helpdesk' })).toEqual({ jobsReturned: 1 })
    expect(await jobRow(job)).toMatchObject({ status: 'new', assigneeId: null })
    expect((await ramesh.api.me.get()).active!.role).toBe('helpdesk')
  })
  it('does not let an admin change their own role, or give a role twice', async () => {
    expect(await message(admin.api.team.update({ id: admin.membershipId, role: 'guard' }))).toContain('cannot change your own role')
    await admin.api.team.invite({ name: 'Suresh', phone: suresh.phone, role: 'supervisor' })
    expect(await message(admin.api.team.update({ id: suresh.membershipId, role: 'supervisor' }))).toBe('Suresh already has that role here.')
  })
})

describe('suspending', () => {
  it('signs the person out at once and gives their work to others', async () => {
    const working = await giveJob(ramesh, { status: 'in_progress', respondedAt: w.clock })
    // Two hours were left on the clock when it was put on hold, five hours ago.
    const held = await giveJob(ramesh, { status: 'on_hold', priority: 'high', heldAt: new Date(w.clock.getTime() - 5 * HOUR), resolveBy: new Date(w.clock.getTime() - 3 * HOUR), holdReason: 'part' })
    const fixed = await giveJob(ramesh, { status: 'resolved', resolvedAt: w.clock })
    const invite = await admin.api.team.reinvite({ id: ramesh.membershipId })
    const plan = newId('pln')
    const order = newId('wo')
    await w.db.insert(schema.upkeepPlans).values({ id: plan, societyId: soc.id, title: 'Pump check', everyDays: 7, checklist: [], nextOn: THU, assigneeId: ramesh.userId })
    await w.db.insert(schema.workOrders).values({ id: order, societyId: soc.id, planId: plan, title: 'Pump check', dueOn: WED, checklist: [], assigneeId: ramesh.userId, status: 'in_progress', startedAt: w.clock })

    expect(await admin.api.team.suspend({ id: ramesh.membershipId, reason: 'Took cash from a resident' })).toEqual({ jobsReturned: 2 })
    expect(await message(ramesh.api.me.get())).toBe('Please sign in again.')
    expect(await message((await w.as(null)).auth.acceptInvite({ token: invite.token }))).toContain('has expired')
    expect(await jobRow(working)).toMatchObject({ status: 'new', assigneeId: null, respondedAt: null })
    const back = await jobRow(held)
    expect(back).toMatchObject({ status: 'new', assigneeId: null, heldAt: null, holdReason: '' })
    expect(back.resolveBy.getTime() + back.heldMs).toBe(w.clock.getTime() + 2 * HOUR)
    expect(await jobRow(fixed)).toMatchObject({ status: 'resolved', assigneeId: ramesh.userId })
    expect((await w.db.select().from(schema.workOrders).where(eq(schema.workOrders.id, order)))[0]).toMatchObject({ assigneeId: null, status: 'due', startedAt: null })
    expect((await w.db.select().from(schema.upkeepPlans).where(eq(schema.upkeepPlans.id, plan)))[0]!.assigneeId).toBeNull()
    expect(await inbox(anil)).toEqual(['2 jobs need someone new'])
    const [event] = await w.db.select().from(schema.ticketEvents).where(eq(schema.ticketEvents.ticketId, working))
    expect(event).toMatchObject({ kind: 'comment', actorId: admin.userId, internal: false, note: 'Ramesh is not available, so this job is waiting for someone else.' })
    expect(await rowOf(ramesh)).toMatchObject({ status: 'suspended', openJobs: 0, today: null })
  })
  it('gives a job its time back even after a hold longer than the column can count', async () => {
    // One working day was left, forty days ago.
    const job = await giveJob(ramesh, { status: 'on_hold', heldAt: new Date(w.clock.getTime() - 40 * DAY), resolveBy: new Date(w.clock.getTime() - 39 * DAY) })
    await admin.api.team.suspend({ id: ramesh.membershipId })
    const back = await jobRow(job)
    expect(back).toMatchObject({ status: 'new', heldMs: 2_147_483_647 })
    expect(new Date(back.resolveBy.getTime() + back.heldMs)).toEqual(atTime(THU, '10:30'))
  })
  it('only closes the door here: other roles stay signed in', async () => {
    const hat = await admin.api.team.invite({ name: 'Meera', phone: meera.phone, role: 'helpdesk' })
    await admin.api.team.suspend({ id: hat.id })
    expect((await meera.api.me.get()).active!.role).toBe('resident')
  })
  it('refuses yourself, and the second time', async () => {
    expect(await message(admin.api.team.suspend({ id: admin.membershipId }))).toContain('cannot suspend yourself')
    await admin.api.team.suspend({ id: suresh.membershipId })
    expect(await message(admin.api.team.suspend({ id: suresh.membershipId }))).toBe('Suresh is already suspended.')
    expect(await message(admin.api.team.reinvite({ id: suresh.membershipId }))).toBe('Suresh is suspended. Restore them first.')
  })
  it('can be undone', async () => {
    await admin.api.team.suspend({ id: suresh.membershipId })
    await admin.api.team.restore({ id: suresh.membershipId })
    const { token } = await admin.api.team.reinvite({ id: suresh.membershipId })
    const session = await (await w.as(null)).auth.acceptInvite({ token })
    expect((await (await w.as(session.token)).me.get()).active!.role).toBe('guard')
    expect(await message(admin.api.team.restore({ id: suresh.membershipId }))).toBe('Suresh is already active.')
  })
})

describe('punching in', () => {
  it('is on time until fifteen minutes past, late after that, and once a day', async () => {
    at(WED, '09:15')
    expect(await suresh.api.team.punchIn({})).toMatchObject({ day: WED, status: 'present', lateBy: 0, state: 'on_duty', metres: null, note: '' })
    at(WED, '09:20')
    expect(await ramesh.api.team.punchIn({})).toMatchObject({ status: 'late', lateBy: 20 })
    expect(await message(suresh.api.team.punchIn({}))).toBe('You have already punched in, at 9:15 am.')
    at(WED, '18:05')
    expect(await suresh.api.team.punchOut()).toMatchObject({ state: 'finished', minutes: 530 })
    expect(await message(suresh.api.team.punchOut())).toBe('You have already punched out, at 6:05 pm.')
    expect(await message(suresh.api.team.punchIn({}))).toContain('already punched in')
    expect(await message(anil.api.team.punchOut())).toBe('You have not punched in yet.')
  })

  it('counts a double tap once', async () => {
    const taps = await Promise.allSettled([suresh.api.team.punchIn({}), suresh.api.team.punchIn({}), suresh.api.team.punchIn({})])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    const outs = await Promise.allSettled([suresh.api.team.punchOut(), suresh.api.team.punchOut()])
    expect(outs.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
  })

  it('checks the place when it is given, and notes when it is not', async () => {
    const place = await w.society('SIT', (s) => (s.site = { ...GATE, radiusMetres: 300 }))
    const [near, far, shy] = [await w.person('guard', place.id), await w.person('guard', place.id), await w.person('guard', place.id)]
    expect(await near.api.team.punchIn({ lat: GATE.lat + 0.002, lng: GATE.lng })).toMatchObject({ metres: 222, note: '' })
    expect(await message(far.api.team.punchIn({ lat: GATE.lat + 0.02, lng: GATE.lng }))).toBe('You are 2.2 km from SIT Greens. Punch in when you get here.')
    expect((await far.api.team.myDay()).canPunchIn).toBe(true)
    expect(await shy.api.team.punchIn({ lat: null, lng: null })).toMatchObject({ metres: null, note: 'Location not shared' })
    // A supervisor who reads Hindi corrects the day: the form sends the note back as it was read, and the book keeps it in English.
    const day = istDay(w.clock)
    const boss = await w.person('supervisor', place.id)
    const noteOf = async (who: Awaited<ReturnType<World['as']>>) => ((await who.team.attendance({ day })).people as { userId: string; note?: string }[]).find((p) => p.userId === shy.userId)!.note!
    const bossHi = await w.as(boss.token, undefined, 'hi')
    const read = await noteOf(bossHi)
    expect(read).toBe('लोकेशन नहीं मिली')
    await bossHi.team.markFor({ userId: shy.userId, day, status: 'present', note: read })
    expect(await noteOf(boss.api)).toBe('Location not shared')
    expect((await shy.api.team.myDay()).checksPlace).toBe(true)
  })

  it('records the distance but refuses nobody when the check is off', async () => {
    const place = await w.society('OFF', (s) => (s.site = { ...GATE, radiusMetres: 0 }))
    const guard = await w.person('guard', place.id)
    expect(await guard.api.team.punchIn({ lat: GATE.lat + 0.02, lng: GATE.lng })).toMatchObject({ metres: 2224, note: '' })
    // Nobody has set where this society is, so there is nothing to measure from.
    expect(await suresh.api.team.punchIn(GATE)).toMatchObject({ metres: null, note: '' })
  })

  it('keeps a night shift on the day it started', async () => {
    await usualShift(suresh, 'C')
    at(WED, '21:55')
    expect(await suresh.api.team.punchIn({})).toMatchObject({ day: WED, status: 'present', shift: 'C' })
    at(THU, '02:00')
    expect(await suresh.api.team.myDay()).toMatchObject({ today: { day: WED, state: 'on_duty' }, canPunchIn: false, canPunchOut: true })
    expect((await rowOf(suresh)).today).toMatchObject({ day: WED, state: 'on_duty' })
    at(THU, '06:02')
    expect(await suresh.api.team.punchOut()).toMatchObject({ day: WED, state: 'finished', minutes: 487 })
    // The phone now offers tonight's shift. A slip of the thumb must not use it up.
    expect(await suresh.api.team.myDay()).toMatchObject({ today: { day: THU, state: 'expected' }, canPunchIn: false, punchOpensAt: atTime(THU, '18:00') })
    expect(await message(suresh.api.team.punchIn({}))).toContain('Your shift is 10:00 pm to 6:00 am. You can punch in from 6:00 pm.')
    at(THU, '21:50')
    expect(await suresh.api.team.punchIn({})).toMatchObject({ day: THU, status: 'present' })
  })

  it('counts a guard who arrives after midnight as late for last night, not early for tonight', async () => {
    await usualShift(suresh, 'C')
    at(THU, '00:40')
    expect((await suresh.api.team.myDay()).today).toMatchObject({ day: WED, state: 'missing' })
    expect(await suresh.api.team.punchIn({})).toMatchObject({ day: WED, status: 'late', lateBy: 160 })
  })

  it('goes by the roster before the normal shift', async () => {
    await anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: WED, shift: 'B', post: 'Tower B' }, { userId: ramesh.userId, day: WED, shift: 'OFF' }] })
    at(WED, '14:10')
    expect(await suresh.api.team.punchIn({})).toMatchObject({ status: 'present', shift: 'B', post: 'Tower B' })
    expect(await ramesh.api.team.punchIn({})).toMatchObject({ status: 'present', lateBy: 0, note: 'Came in on a day off' })
  })

  it('does not show a forgotten punch-out as a day-long shift', async () => {
    await suresh.api.team.punchIn({})
    at(THU, '09:00')
    expect(await suresh.api.team.myDay()).toMatchObject({ today: { day: THU, state: 'expected' }, canPunchIn: true, canPunchOut: false })
    expect(await message(suresh.api.team.punchOut())).toBe('You have not punched in yet.')
    expect(await suresh.api.team.punchIn({})).toMatchObject({ day: THU })
  })
})

describe('the roster', () => {
  it('saves many cells at once, last word wins, and shows the week from Monday', async () => {
    const cells = [THU, '2027-01-01', '2027-01-02'].map((day) => ({ userId: suresh.userId, day, shift: 'A' as const }))
    await anil.api.team.setRoster({ cells: [...cells, { userId: suresh.userId, day: '2027-01-03', shift: 'A' }, { userId: suresh.userId, day: '2027-01-03', shift: 'OFF' }] })
    await anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: THU, shift: 'C', post: 'Main gate' }] })
    const week = await anil.api.team.roster({ day: '2027-01-03' })
    expect(week).toMatchObject({ from: '2026-12-28', to: '2027-01-03' })
    expect(week.days.map((d) => d.past)).toEqual([true, true, false, false, false, false, false])
    const row = week.people.find((p) => p.userId === suresh.userId)!
    expect(row.cells.map((c) => c.shift)).toEqual(['G', 'G', 'G', 'C', 'A', 'A', 'OFF'])
    expect(row.cells.map((c) => c.rostered)).toEqual([false, false, false, true, true, true, true])
    expect(row.cells[3]!.post).toBe('Main gate')
    expect((await suresh.api.team.myDay()).week.map((d) => d.shift)).toEqual(['G', 'G', 'G', 'C', 'A', 'A', 'OFF'])
  })
  it('tells each person once, in their language, and only about what changed', async () => {
    const kishan = await w.person('guard', soc.id)
    await kishan.api.me.update({ lang: 'hi' })
    const cells = [suresh, kishan].map((p) => ({ userId: p.userId, day: THU, shift: 'C' as const }))
    await anil.api.team.setRoster({ cells: [...cells, { userId: ramesh.userId, day: THU, shift: 'G' }] })
    const latest = async (p: Person) => (await p.api.me.notifications({})).items[0]
    expect(await latest(suresh)).toMatchObject({ title: 'Your shifts have changed', body: 'Thu, 31 Dec: Night, 10:00 pm to 6:00 am' })
    expect(await latest(kishan)).toMatchObject({ title: 'आपकी शिफ्ट बदल गई है', body: 'Thu, 31 Dec: रात, 10:00 pm से 6:00 am' })
    expect(await inbox(ramesh)).toEqual([])
    w.later(MINUTE)
    await anil.api.team.setRoster({ cells: [THU, '2027-01-02'].map((day) => ({ userId: kishan.userId, day, shift: 'A' })) })
    expect((await latest(kishan))!.body).toBe('Thu, 31 Dec से Sat, 2 Jan')
  })
  it('says so when only the post changes, and goes back to their usual one when it is cleared', async () => {
    await w.db.update(schema.memberships).set({ post: 'Main gate' }).where(eq(schema.memberships.id, suresh.membershipId))
    const save = (post: string) => anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: THU, shift: 'G', post }] })
    await save('Main gate')
    expect(await inbox(suresh)).toHaveLength(0)
    await save('Tower B')
    await save('')
    expect(await inbox(suresh)).toHaveLength(2)
    expect((await anil.api.team.roster({})).people.find((p) => p.userId === suresh.userId)!.cells[3]).toMatchObject({ post: 'Main gate', rostered: true })
  })
  it('will not rewrite the past, or roster someone who does not work here', async () => {
    expect(await message(anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: '2026-12-29', shift: 'A' }] }))).toBe('Tue, 29 Dec has passed. Correct the attendance for that day instead.')
    const outsider = await w.person('guard', (await w.society('NEE')).id)
    for (const p of [outsider, meera]) expect(await message(anil.api.team.setRoster({ cells: [{ userId: p.userId, day: THU, shift: 'A' }] }))).toBe('We could not find that person.')
    expect(await message(anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: '2026-02-31', shift: 'A' }] }))).toContain('Pick a date.')
  })
  it('copies a week without undoing what is already planned', async () => {
    await anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: THU, shift: 'C' }, { userId: suresh.userId, day: '2027-01-01', shift: 'C' }, { userId: ramesh.userId, day: THU, shift: 'B' }, { userId: suresh.userId, day: '2027-01-07', shift: 'OFF' }] })
    expect(await anil.api.team.copyWeek({ from: WED, to: '2027-01-06' })).toEqual({ copied: 2, kept: 1 })
    const next = await anil.api.team.roster({ day: '2027-01-04' })
    expect(next.people.find((p) => p.userId === suresh.userId)!.cells.slice(3, 5).map((c) => c.shift)).toEqual(['OFF', 'C'])
    expect(await message(anil.api.team.copyWeek({ from: '2027-02-01', to: '2027-02-08' }))).toContain('nothing to copy')
    expect(await message(anil.api.team.copyWeek({ from: WED, to: THU }))).toBe('Choose a different week to copy to.')
    expect(await message(anil.api.team.copyWeek({ from: WED, to: '2026-12-20' }))).toBe('That week has passed.')
  })
  it('does not trip when everything it would copy has already passed', async () => {
    at('2026-12-21', '10:00')
    await anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: '2026-12-21', shift: 'A' }] })
    at('2027-01-03', '10:00')
    expect(await message(anil.api.team.copyWeek({ from: '2026-12-21', to: '2027-01-03' }))).toContain('already passed')
  })
})

describe('the attendance book', () => {
  it('shows a day, and adds up a month', async () => {
    at('2026-12-27', '10:00')
    await anil.api.team.setRoster({ cells: [{ userId: suresh.userId, day: '2026-12-27', shift: 'OFF' }, { userId: suresh.userId, day: '2026-12-28', shift: 'G' }] })
    at('2026-12-29', '09:05')
    await suresh.api.team.punchIn({})
    at('2026-12-29', '18:05')
    await suresh.api.team.punchOut()
    at(WED, '09:40')
    await suresh.api.team.punchIn({})
    const today = await anil.api.team.attendance({})
    if (today.view !== 'day') throw new Error('expected a day')
    expect(today).toMatchObject({ day: WED, totals: { late: 1, onDuty: 1, missing: 3 } })
    expect(today.people.find((p) => p.userId === suresh.userId)).toMatchObject({ name: 'Suresh', role: 'guard', status: 'late', lateBy: 40, state: 'on_duty', inAt: w.clock })
    const month = await anil.api.team.attendance({ month: '2026-12' })
    if (month.view !== 'month') throw new Error('expected a month')
    const row = month.people.find((p) => p.userId === suresh.userId)!
    expect(row.cells).toHaveLength(31)
    // Sunday off and Monday's missed shift follow from the roster. Days nobody planned stay blank.
    expect(row.cells.slice(25).map((c) => [c.status, c.marked])).toEqual([[null, false], ['week_off', false], ['absent', false], ['present', true], ['late', true], [null, false]])
    expect(row.totals).toEqual({ present: 1, late: 1, halfDay: 0, leave: 0, absent: 1, weekOff: 1, minutes: 540 })
    expect((await suresh.api.team.myDay()).month.totals).toEqual(row.totals)
  })

  it('has no line for somebody before they came, and does not miss them on the day they were added', async () => {
    at(WED, '15:00')
    const kiran = await w.person('technician', soc.id, { name: 'Kiran' })
    await w.db.update(schema.memberships).set({ createdAt: w.clock }).where(eq(schema.memberships.id, kiran.membershipId))
    const on = async (day: string) => {
      const book = await anil.api.team.attendance({ day })
      return book.view === 'day' ? book.people.find((p) => p.userId === kiran.userId) : undefined
    }
    expect(await on('2026-12-29')).toBeUndefined()
    expect(await on(WED)).toMatchObject({ state: 'expected' })
    const month = await anil.api.team.attendance({ month: '2026-12' })
    expect(month.view === 'month' && month.people.find((p) => p.userId === kiran.userId)).toMatchObject({ since: WED })
    // Work written down for an earlier day stays in the book.
    await anil.api.team.markFor({ userId: kiran.userId, day: '2026-12-29', status: 'present' })
    expect(await on('2026-12-29')).toMatchObject({ status: 'present' })
    at(THU, '15:00')
    expect(await on(THU)).toMatchObject({ state: 'missing' })
  })

  it('lets a supervisor write it for someone, with times on the right side of midnight', async () => {
    await usualShift(suresh, 'C')
    await anil.api.team.markFor({ userId: suresh.userId, day: '2026-12-29', status: 'present', inAt: '22:05', outAt: '06:10', note: 'Phone was dead' })
    const day = await anil.api.team.attendance({ day: '2026-12-29' })
    expect(day.view === 'day' && day.people.find((p) => p.userId === suresh.userId)).toMatchObject({ status: 'present', inAt: atTime('2026-12-29', '22:05'), outAt: atTime(WED, '06:10'), minutes: 485, note: 'Phone was dead', markedBy: 'Anil' })
    // Leaving a time out keeps what was there.
    await anil.api.team.markFor({ userId: suresh.userId, day: '2026-12-29', status: 'half_day', outAt: '01:00' })
    const after = await anil.api.team.attendance({ day: '2026-12-29' })
    expect(after.view === 'day' && after.people.find((p) => p.userId === suresh.userId)).toMatchObject({ status: 'half_day', inAt: atTime('2026-12-29', '22:05'), outAt: atTime(WED, '01:00') })
    const entries = await w.db.select().from(schema.auditLog).where(and(eq(schema.auditLog.action, 'attendance.mark'), eq(schema.auditLog.entityId, suresh.userId)))
    expect(entries.map((e) => e.summary)).toEqual(['Anil marked Suresh present for Tue, 29 Dec: Phone was dead', 'Anil marked Suresh half day for Tue, 29 Dec'])
    expect(await inbox(suresh)).toEqual(['You are marked half day for Tue, 29 Dec'])
  })

  it('refuses times that cannot be right', async () => {
    const mark = (over: object) => message(anil.api.team.markFor({ userId: suresh.userId, day: '2026-12-29', status: 'present', ...over }))
    expect(await mark({ outAt: '18:00' })).toBe('Enter the time they came in as well.')
    expect(await mark({ inAt: '09:00', outAt: '08:00' })).toContain('more than sixteen hours')
    expect(await mark({ day: WED, inAt: '11:00' })).toBe('That time has not come yet.')
    expect(await mark({ day: THU })).toContain('Only leave can be marked ahead')
  })

  it('hands back jobs when someone calls in sick, and lets them come in after all', async () => {
    const job = await giveJob(ramesh)
    expect(await anil.api.team.markFor({ userId: ramesh.userId, day: WED, status: 'leave', note: 'Fever' })).toEqual({ jobsReturned: 1 })
    expect((await jobRow(job)).status).toBe('new')
    expect(await ramesh.api.team.myDay()).toMatchObject({ today: { state: 'leave', note: 'Fever', markedBy: 'Anil' }, canPunchIn: true })
    expect(await ramesh.api.team.punchIn({})).toMatchObject({ status: 'present', note: 'Came in while on leave', markedBy: null })
    // Yesterday's absence is no reason to take today's work away.
    const other = await giveJob(ramesh)
    expect(await anil.api.team.markFor({ userId: ramesh.userId, day: '2026-12-29', status: 'absent' })).toEqual({ jobsReturned: 0 })
    expect((await jobRow(other)).status).toBe('assigned')
  })

  it('does not let anybody write their own', async () => {
    expect(await message(anil.api.team.markFor({ userId: anil.userId, day: WED, status: 'present' }))).toBe('You cannot mark your own attendance. Ask the admin.')
    expect(await message(admin.api.team.markFor({ userId: admin.userId, day: WED, status: 'present' }))).toBe('You cannot mark your own attendance. A supervisor or another admin can.')
    await anil.api.team.markFor({ userId: admin.userId, day: WED, status: 'present', inAt: '09:00' })
    expect(await message(admin.api.team.punchIn({}))).toContain('already punched in')
    await admin.api.team.markFor({ userId: anil.userId, day: WED, status: 'present' })
    expect(await message(anil.api.team.punchIn({}))).toBe('Farah has already marked you present.')
  })

  it('keeps someone who has left on the days they worked', async () => {
    await suresh.api.team.punchIn({})
    await admin.api.team.suspend({ id: suresh.membershipId })
    const here = async (input: { month?: string; day?: string }) => (await anil.api.team.attendance(input)).people.some((p) => p.userId === suresh.userId)
    expect([await here({ month: '2026-12' }), await here({ day: WED }), await here({ day: '2026-12-29' }), await here({ month: '2027-01' })]).toEqual([true, true, false, false])
    expect((await anil.api.team.roster({})).people.some((p) => p.userId === suresh.userId)).toBe(false)
  })
})

describe('leave', () => {
  const ask = (p: Person, fromDay: string, toDay = fromDay) => p.api.team.askLeave({ fromDay, toDay, reason: 'Sister’s wedding' })

  it('marks every day, gives back today’s jobs and tells both sides', async () => {
    const job = await giveJob(ramesh, { status: 'accepted' })
    const { id } = await ask(ramesh, WED, '2027-01-01')
    expect(await inbox(anil)).toEqual(['Ramesh asked for leave'])
    const { items } = await anil.api.team.leaves({ only: 'pending' })
    expect(items).toMatchObject([{ id, name: 'Ramesh', role: 'technician', days: 3, openJobs: 1, canDecide: true, alsoAway: [] }])
    expect(await anil.api.team.decideLeave({ leaveId: id, approve: true })).toEqual({ status: 'approved', jobsReturned: 1 })
    expect(await jobRow(job)).toMatchObject({ status: 'new', assigneeId: null })
    expect(await inbox(ramesh)).toEqual(['Leave approved'])
    const mine = await ramesh.api.team.myDay()
    expect(mine.week.map((d) => d.status)).toEqual([null, null, 'leave', 'leave', 'leave', null, null])
    expect(mine.leaves[0]).toMatchObject({ status: 'approved', decidedBy: 'Anil', days: 3 })
    // The next supervisor on shift hears about it; the one who decided already knows.
    const helpdesk = await w.person('helpdesk', soc.id)
    expect(await inbox(helpdesk)).toEqual([])
    expect((await anil.api.team.roster({ day: WED })).people.find((p) => p.userId === ramesh.userId)!.cells.map((c) => c.onLeave)).toEqual([false, false, true, true, true, false, false])
  })

  it('tells other supervisors and the helpdesk about the jobs', async () => {
    const pooja = await w.person('helpdesk', soc.id)
    const second = await w.person('supervisor', soc.id)
    await giveJob(ramesh)
    const { id } = await ask(ramesh, WED)
    await anil.api.team.decideLeave({ leaveId: id, approve: true })
    expect(await inbox(pooja)).toEqual(['1 job needs someone new'])
    expect(await inbox(second)).toContain('1 job needs someone new')
    expect(await inbox(anil)).not.toContain('1 job needs someone new')
  })

  it('leaves jobs alone until the leave begins, then hands them back that morning', async () => {
    const job = await giveJob(ramesh)
    const { id } = await ask(ramesh, THU)
    expect(await anil.api.team.decideLeave({ leaveId: id, approve: true })).toEqual({ status: 'approved', jobsReturned: 0 })
    expect((await jobRow(job)).assigneeId).toBe(ramesh.userId)
    at(THU, '06:35')
    await runDueJobs(w.services, teamJobs)
    expect(await jobRow(job)).toMatchObject({ status: 'new', assigneeId: null })
    expect(await inbox(anil)).toContain('1 job needs someone new')
    const events = await w.db.select().from(schema.ticketEvents).where(eq(schema.ticketEvents.ticketId, job))
    expect(events).toMatchObject([{ actorRole: 'system', actorId: null }])
  })

  it('keeps a day they came to work', async () => {
    await ramesh.api.team.punchIn({})
    const { id } = await ask(ramesh, WED, THU)
    await anil.api.team.decideLeave({ leaveId: id, approve: true })
    expect((await ramesh.api.team.myDay()).week.slice(2, 4).map((d) => d.status)).toEqual(['late', 'leave'])
  })

  it('is decided once, with a reason when it is a no', async () => {
    const { id } = await ask(ramesh, THU)
    expect(await message(anil.api.team.decideLeave({ leaveId: id, approve: false }))).toContain('Say why')
    const answers = await Promise.allSettled([anil.api.team.decideLeave({ leaveId: id, approve: true }), admin.api.team.decideLeave({ leaveId: id, approve: false, note: 'Too few people' })])
    expect(answers.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
    expect(await message(anil.api.team.decideLeave({ leaveId: id, approve: true }))).toContain('has already decided this leave.')
    const no = await ask(suresh, THU)
    await anil.api.team.decideLeave({ leaveId: no.id, approve: false, note: 'Three guards are away' })
    expect((await suresh.api.me.notifications({})).items[0]).toMatchObject({ title: 'Leave not approved', body: 'Thu, 31 Dec. Three guards are away' })
    expect((await suresh.api.team.leaves({ mine: true })).items[0]).toMatchObject({ status: 'rejected', decisionNote: 'Three guards are away' })
    expect((await suresh.api.team.myDay()).week[3]!.status).toBeNull()
  })

  it('shows who else in that role is away then', async () => {
    const kishan = await w.person('guard', soc.id, { name: 'Kishan' })
    const first = await ask(kishan, THU, '2027-01-05')
    await anil.api.team.decideLeave({ leaveId: first.id, approve: true })
    await ask(suresh, '2027-01-04')
    await ask(ramesh, '2027-01-04')
    const { items } = await anil.api.team.leaves({ only: 'pending' })
    expect(Object.fromEntries(items.map((l) => [l.name, l.alsoAway]))).toEqual({ Suresh: ['Kishan'], Ramesh: [] })
  })

  it('refuses overlaps, backwards dates and far-off days, and a double tap asks once', async () => {
    const taps = await Promise.allSettled([ask(ramesh, THU, '2027-01-02'), ask(ramesh, THU, '2027-01-02')])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(ask(ramesh, '2027-01-02', '2027-01-04'))).toBe('You have already asked for leave for Thu, 31 Dec to Sat, 2 Jan.')
    expect(await message(ask(ramesh, '2027-01-04', '2027-01-03'))).toContain('on or after the first day')
    expect(await message(ask(ramesh, '2026-12-20'))).toContain('up to a week after')
    expect(await message(ask(ramesh, '2027-02-01', '2027-04-02'))).toContain('sixty days at most')
    expect(await message(ask(ramesh, '2028-02-01'))).toContain('within the next year')
  })

  it('can be taken back until it is decided', async () => {
    const { id } = await ask(ramesh, THU)
    expect(await message(suresh.api.team.cancelLeave({ leaveId: id }))).toBe('We could not find that leave request.')
    await ramesh.api.team.cancelLeave({ leaveId: id })
    const again = await ask(ramesh, THU)
    await anil.api.team.decideLeave({ leaveId: again.id, approve: true })
    expect(await message(ramesh.api.team.cancelLeave({ leaveId: again.id }))).toContain('already been decided')
  })

  it('shows staff their own, and keeps a supervisor from deciding theirs', async () => {
    await ask(ramesh, THU)
    const { id } = await ask(anil, THU)
    expect((await ramesh.api.team.leaves({})).items.map((l) => l.name)).toEqual(['Ramesh'])
    expect((await anil.api.team.leaves({ mine: true })).items.map((l) => l.name)).toEqual(['Anil'])
    expect((await anil.api.team.leaves({})).items.find((l) => l.id === id)!.canDecide).toBe(false)
    await admin.api.team.suspend({ id: ramesh.membershipId })
    expect((await anil.api.team.leaves({})).items.map((l) => l.name)).toEqual(['Anil'])
    expect(await message(anil.api.team.decideLeave({ leaveId: id, approve: true }))).toBe('You cannot decide your own leave. Ask the admin.')
    await admin.api.team.decideLeave({ leaveId: id, approve: true })
    // The crew and the guards are a supervisor's own people. The office answers to the admin.
    const pooja = await w.person('helpdesk', soc.id, { name: 'Pooja' })
    const hers = await pooja.api.team.askLeave({ fromDay: THU, toDay: THU, reason: 'Wedding' })
    expect((await anil.api.team.leaves({ only: 'pending' })).items).toMatchObject([{ id: hers.id, canDecide: false }])
    expect(await message(anil.api.team.decideLeave({ leaveId: hers.id, approve: true }))).toBe('The admin decides on this leave.')
    expect((await admin.api.team.leaves({ only: 'pending' })).items).toMatchObject([{ id: hers.id, canDecide: true }])
  })

  it('sends an admin’s own request to a second admin, or to head office when there is none', async () => {
    const boss = await w.person('hq', null, { name: 'Arjun' })
    const inside = await w.as(boss.token, soc.id)
    const heard = async (p: Person) => (await p.api.me.notifications({})).items.filter((n) => n.kind === 'leave_asked').map((n) => n.link)
    const { id } = await ask(admin, THU)
    expect(await heard(boss)).toEqual([`/hq/society/${soc.id}/leaves?id=${id}`])
    expect((await admin.api.team.leaves({})).items).toMatchObject([{ id, canDecide: false }])
    expect(await message(admin.api.team.decideLeave({ leaveId: id, approve: true }))).toBe('You cannot decide your own leave. Another admin does, or head office.')
    expect(await message(admin.api.team.markFor({ userId: admin.userId, day: WED, status: 'present' }))).toBe('You cannot mark your own attendance. A supervisor or another admin can.')
    // Head office answers for the admin and leaves everybody else to the society.
    const crew = await ask(ramesh, THU)
    expect((await inside.team.leaves({ only: 'pending' })).items.map((l) => [l.name, l.canDecide])).toEqual(expect.arrayContaining([[admin.name, true], ['Ramesh', false]]))
    expect(await message(inside.team.decideLeave({ leaveId: crew.id, approve: true }))).toBe('The admin decides on this leave.')
    expect(await inside.team.decideLeave({ leaveId: id, approve: true })).toMatchObject({ status: 'approved' })

    const second = await w.person('admin', soc.id, { name: 'Zoya' })
    const next = await ask(admin, FRI)
    expect([(await heard(boss)).length, await heard(second)]).toEqual([1, [`/leaves?id=${next.id}`]])
    expect(await second.api.team.decideLeave({ leaveId: next.id, approve: true })).toMatchObject({ status: 'approved' })
  })
})

describe('thanks and ratings', () => {
  const rate = (p: Person, stars: number) => giveJob(p, { status: 'closed', resolvedAt: w.clock, rating: stars, visits: 1 })

  it('lists who said thank you and for which job', async () => {
    const job = await giveJob(ramesh, { status: 'closed' })
    await w.db.insert(schema.kudos).values({ id: newId('kud'), societyId: soc.id, toUserId: ramesh.userId, fromUserId: meera.userId, ticketId: job, kind: 'neat', note: 'Cleaned up after', createdAt: w.clock })
    const mine = await ramesh.api.team.kudos()
    expect(mine).toMatchObject({ items: [{ from: 'Meera', unit: 'A-101', title: 'Leaking tap', kind: 'neat', note: 'Cleaned up after' }], counts: { quick: 0, polite: 0, neat: 1, extra_mile: 0 }, more: false })
    expect((await suresh.api.team.kudos()).items).toHaveLength(0)
  })
  it('shows no average below five ratings, to them or to their manager', async () => {
    for (const stars of [5, 4, 5, 5]) await rate(ramesh, stars)
    expect(await ramesh.api.team.kudos()).toMatchObject({ ratings: 4, rating: null, ratingsNeeded: 5 })
    expect(await rowOf(ramesh)).toMatchObject({ ratings: 4, rating: null })
    await rate(ramesh, 4)
    expect(await ramesh.api.team.kudos()).toMatchObject({ ratings: 5, rating: 4.6 })
    expect(await rowOf(ramesh)).toMatchObject({ rating: 4.6, done: 5, onTimePct: 100, firstVisitPct: 100 })
  })
})

describe('one person in detail', () => {
  it('puts their month, jobs, leave and thanks on one page', async () => {
    await ramesh.api.team.punchIn({})
    await giveJob(ramesh, { unitId: null, place: 'Basement 1', title: 'Pump leaking' })
    await ramesh.api.team.askLeave({ fromDay: THU, toDay: THU, reason: 'Bank work' })
    const p = await anil.api.team.person({ id: ramesh.membershipId })
    expect(p).toMatchObject({ name: 'Ramesh', phone: ramesh.phone, openJobs: 1, rating: null, rounds: null, today: { state: 'on_duty' }, jobs: [{ title: 'Pump leaking', unit: null, place: 'Basement 1' }], leaves: [{ status: 'pending' }], kudos: [], month: { month: '2026-12', totals: { late: 1 } } })
    expect(p.week).toHaveLength(7)
    expect((await anil.api.team.person({ id: suresh.membershipId })).rounds).toEqual({ done: 0, incomplete: 0 })
  })
})

describe('who may do what', () => {
  it('lets a supervisor see the team but not change it', async () => {
    expect((await anil.api.team.staff()).items.map((p) => p.name).sort()).toEqual(['Anil', 'Farah', 'Ramesh', 'Suresh'])
    const id = suresh.membershipId
    const { team } = anil.api
    expect(await refusals(team.invite({ name: 'Gopal', phone: '9811200009', role: 'guard' }), team.reinvite({ id }), team.update({ id, shift: 'A' }), team.suspend({ id }), team.restore({ id }))).toEqual(['Your role does not allow this.'])
  })
  it('keeps the team list and the book from guards, crew and residents', async () => {
    for (const { userId, api: { team } } of [suresh, ramesh, meera])
      expect(
        await refusals(team.staff(), team.person({ id: suresh.membershipId }), team.attendance({}), team.roster({}), team.setRoster({ cells: [{ userId, day: THU, shift: 'OFF' }] }), team.copyWeek({ from: WED, to: '2027-01-06' }), team.markFor({ userId, day: WED, status: 'present' }), team.decideLeave({ leaveId: 'lve_x', approve: true })),
      ).toEqual(['Your role does not allow this.'])
    const { team } = meera.api
    expect(await refusals(team.myDay(), team.punchIn({}), team.punchOut(), team.kudos(), team.leaves({}), team.askLeave({ fromDay: THU, toDay: THU, reason: 'Trip' }))).toEqual(['Your role does not allow this.'])
  })
  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const [outsideAdmin, outsideBoss] = [await w.person('admin', other.id), await w.person('supervisor', other.id)]
    const { id: leaveId } = await ramesh.api.team.askLeave({ fromDay: THU, toDay: THU, reason: 'Trip' })
    expect((await outsideAdmin.api.team.staff()).items.map((p) => p.userId)).not.toContain(suresh.userId)
    const id = suresh.membershipId
    const { team } = outsideAdmin.api
    expect(await refusals(team.person({ id }), team.update({ id, shift: 'A' }), team.suspend({ id }), team.restore({ id }), team.reinvite({ id }), team.markFor({ userId: suresh.userId, day: WED, status: 'absent' }))).toEqual(['We could not find that person.'])
    expect(await message(outsideBoss.api.team.decideLeave({ leaveId, approve: true }))).toBe('We could not find that leave request.')
    expect((await outsideBoss.api.team.leaves({})).items).toHaveLength(0)
    // The same person can work in both places, one attendance book each.
    await suresh.api.team.punchIn({})
    const both = await outsideAdmin.api.team.invite({ name: 'Suresh', phone: suresh.phone, role: 'guard' })
    expect((await outsideAdmin.api.team.person({ id: both.id })).today).toMatchObject({ status: null, state: 'expected' })
  })
  it('does not treat a resident as staff', async () => {
    expect(await message(admin.api.team.suspend({ id: meera.membershipId }))).toBe('We could not find that person.')
  })
  it('lets head office manage a team once it has chosen the society', async () => {
    const hq = await w.person('hq', null)
    expect(await message(hq.api.team.staff())).toBe('Choose a society first.')
    const inside = await w.as(hq.token, soc.id)
    expect((await inside.team.invite({ name: 'New Admin', phone: '9811200010', role: 'admin' })).token).toHaveLength(32)
  })
})
