import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
let w: World
let soc: Awaited<ReturnType<World['society']>>
let guard: Person
let desk: Person
let meera: Person
let arun: Person
let a101: string
let a102: string

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  a101 = soc.units[0]!.id
  a102 = soc.units[1]!.id
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [a101] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [a102] })
  w.events.length = 0
})

const register = (over: Partial<Parameters<typeof guard.api.helpers.save>[0]> = {}) => guard.api.helpers.save({ name: 'Sunita Devi', kind: 'maid', ...over })
const inbox = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.title)
const at = (ist: string) => void (w.clock = new Date(`${ist}:00+05:30`))

describe('registering a helper', () => {
  it('gives a six-digit code that stays with them, and shows them as not verified until the office says so', async () => {
    const { id, code } = await register({ phone: '98111 22233', unitIds: [a101] })
    expect(code).toMatch(/^\d{6}$/)
    expect((await meera.api.helpers.mine({})).items[0]).toMatchObject({ name: 'Sunita Devi', verifiedOn: null, unit: 'A-101' })
    expect(await message(guard.api.helpers.save({ id, name: 'Sunita Devi', kind: 'maid', verifiedOn: '2026-12-01' }))).toBe('Only the office can record a police check.')
    expect(await message(desk.api.helpers.save({ id, name: 'Sunita Devi', kind: 'maid', verifiedOn: '2027-01-01' }))).toContain('has not come yet')
    expect(await message(desk.api.helpers.save({ id, name: 'Sunita Devi', kind: 'maid', verifiedOn: '2026-02-31' }))).toContain('Pick a date')
    expect((await desk.api.helpers.save({ id, name: 'Sunita D', kind: 'cook', verifiedOn: '2026-12-01', idLast4: '4821' })).code).toBe(code)
    expect((await desk.api.helpers.list({})).items[0]).toMatchObject({ name: 'Sunita D', kind: 'cook', verifiedOn: '2026-12-01', idLast4: '4821', phone: '9811122233', flats: [{ unit: 'A-101' }] })
  })

  it('keeps full phone numbers and ID digits in the office', async () => {
    const { id } = await register({ phone: '9811122233' })
    await desk.api.helpers.save({ id, name: 'Sunita Devi', kind: 'maid', idLast4: '4821' })
    expect((await guard.api.helpers.list({})).items[0]).toMatchObject({ phone: '98xxxxxx33', idLast4: '' })
    expect((await guard.api.helpers.list({ search: '981112' })).items).toHaveLength(0)
    expect((await desk.api.helpers.list({ search: '981112' })).items).toHaveLength(1)
    expect((await guard.api.helpers.list({ search: '+91 98111 22233' })).items).toHaveLength(1)
  })

  it('finds them by name, code or flat', async () => {
    const { code } = await register({ unitIds: [a102] })
    await register({ name: 'Raju', kind: 'driver' })
    for (const search of ['sunita', code, 'a 102']) expect((await guard.api.helpers.list({ search })).items.map((h) => h.name), search).toEqual(['Sunita Devi'])
    expect((await guard.api.helpers.list({ kind: 'driver' })).items.map((h) => h.name)).toEqual(['Raju'])
    expect((await guard.api.helpers.list({ search: 'nobody' })).items).toHaveLength(0)
  })

  it('does not register one person twice, but lets a couple share a phone', async () => {
    const { code } = await register({ phone: '9811122233' })
    expect(await message(register({ name: ' sunita  devi', phone: '9811122233' }))).toBe(`Sunita Devi is already registered. The code is ${code}.`)
    expect((await register({ name: 'Mohan', kind: 'driver', phone: '9811122233' })).code).not.toBe(code)
    const taps = await Promise.allSettled([register({ name: 'Raju', phone: '9811122244' }), register({ name: 'Raju', phone: '9811122244' })])
    expect(taps.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
  })

  it('makes the list of flats exactly what was ticked', async () => {
    const { id } = await register({ unitIds: [a101, a102] })
    await guard.api.helpers.save({ id, name: 'Sunita Devi', kind: 'maid', unitIds: [a102] })
    expect((await meera.api.helpers.mine({})).items).toHaveLength(0)
    expect((await arun.api.helpers.mine({})).items).toHaveLength(1)
    await guard.api.helpers.save({ id, name: 'Sunita Devi', kind: 'nanny' })
    expect((await arun.api.helpers.mine({})).items[0]).toMatchObject({ kind: 'nanny' })
  })
})

describe('checking in and out', () => {
  it('takes a code or a tap, and tells every flat they work in', async () => {
    await meera.api.me.subscribePush({ endpoint: 'https://push.example/meera', p256dh: 'k', auth: 'a' })
    const { id, code } = await register({ unitIds: [a101, a102] })
    expect(await guard.api.helpers.checkIn({ code })).toMatchObject({ id, name: 'Sunita Devi', already: false, flats: ['A-101', 'A-102'], verifiedOn: null, inAt: w.clock })
    expect(await inbox(meera)).toEqual(['Sunita Devi has come in'])
    expect(await inbox(arun)).toEqual(['Sunita Devi has come in'])
    await new Promise((r) => setTimeout(r, 10))
    expect(w.pushes.map((p) => p.title)).toEqual(['Sunita Devi has come in'])
    expect(w.events.some((e) => e.type === 'refresh' && e.touch.includes('helpers') && e.to?.unitIds?.includes(a101))).toBe(true)

    w.later(2 * HOUR)
    expect(await guard.api.helpers.checkOut({ helperId: id })).toMatchObject({ outAt: w.clock, already: false })
    expect(await guard.api.helpers.checkOut({ helperId: id })).toMatchObject({ outAt: w.clock, already: true })
    w.later(5 * HOUR)
    expect((await guard.api.helpers.checkIn({ helperId: id })).already).toBe(false)
    expect(await inbox(meera)).toHaveLength(2)
  })

  it('changes nothing and tells nobody when they are already inside', async () => {
    const { code } = await register({ unitIds: [a101] })
    const first = await guard.api.helpers.checkIn({ code })
    w.later(20 * MINUTE)
    expect(await guard.api.helpers.checkIn({ code })).toMatchObject({ already: true, inAt: first.inAt })
    expect(await inbox(meera)).toHaveLength(1)
  })

  it('makes one entry when two guards scan the card together', async () => {
    const { id, code } = await register({ unitIds: [a101] })
    const scans = await Promise.all(Array.from({ length: 4 }, () => guard.api.helpers.checkIn({ code })))
    expect(scans.filter((s) => !s.already)).toHaveLength(1)
    expect(await w.db.select().from(schema.helperLogs).where(eq(schema.helperLogs.helperId, id))).toHaveLength(1)
    const outs = await Promise.all([guard.api.helpers.checkOut({ code }), guard.api.helpers.checkOut({ code })])
    expect(outs.filter((s) => !s.already)).toHaveLength(1)
  })

  it('respects a flat that has turned helper alerts off, and an owner who has let the flat', async () => {
    await meera.api.me.update({ muted: ['helpers'] })
    await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.userId, arun.userId))
    const { code } = await register({ unitIds: [a101, a102] })
    await guard.api.helpers.checkIn({ code })
    expect(await inbox(meera)).toHaveLength(0)
    expect(await inbox(arun)).toHaveLength(0)
    expect((await arun.api.helpers.mine({})).items).toHaveLength(0)
  })

  it('counts a new day even when last evening’s exit was forgotten', async () => {
    at('2026-12-29T18:00')
    const { id, code } = await register({ kind: 'cook', unitIds: [a101] })
    await guard.api.helpers.checkIn({ code })
    at('2026-12-30T07:00')
    expect((await meera.api.helpers.mine({})).items[0]).toMatchObject({ state: 'not_come' })
    expect((await guard.api.helpers.checkIn({ code })).already).toBe(false)
    expect((await meera.api.helpers.attendance({ helperId: id, month: '2026-12' })).days.map((d) => d.day)).toEqual(['2026-12-29', '2026-12-30'])
  })

  it('knows a night nurse is still inside in the morning', async () => {
    at('2026-12-29T20:00')
    const { code } = await register({ name: 'Leela', kind: 'nurse', unitIds: [a101] })
    await guard.api.helpers.checkIn({ code })
    at('2026-12-30T07:30')
    expect((await guard.api.helpers.checkIn({ code })).already).toBe(true)
    expect((await guard.api.helpers.today()).inside.map((h) => h.name)).toEqual(['Leela'])
    await guard.api.helpers.checkOut({ code })
    expect((await meera.api.helpers.mine({})).items[0]).toMatchObject({ state: 'left', outAt: w.clock, days: [{ day: '2026-12-29', times: [{ outAt: w.clock }] }] })
  })

  it('says plainly when a code is wrong or someone never came', async () => {
    const { id } = await register()
    expect(await message(guard.api.helpers.checkIn({ code: '000000' }))).toBe('No helper has this code. Check the digits on the card.')
    expect(await message(guard.api.helpers.checkIn({}))).toContain('Scan the card')
    expect(await message(guard.api.helpers.checkIn({ code: '12' }))).toContain('six digits')
    expect(await message(guard.api.helpers.checkOut({ helperId: id }))).toBe('Sunita Devi has not come in today.')
  })
})

describe('blocking', () => {
  it('stops them at the gate with the reason, until the office lets them back', async () => {
    const { id, code } = await register({ phone: '9811122233', unitIds: [a101] })
    expect(await message(guard.api.helpers.block({ helperId: id, reason: ' ' }))).toContain('Enter the reason')
    await guard.api.helpers.block({ helperId: id, reason: 'Theft reported on 28 December' })
    expect(await message(guard.api.helpers.checkIn({ code }))).toBe('Sunita Devi is not allowed in: Theft reported on 28 December')
    expect((await guard.api.gate.checkCode({ code })).problem).toContain('Theft reported')
    expect((await guard.api.helpers.list({ status: 'blocked' })).items).toHaveLength(1)
    expect(await message(guard.api.helpers.unblock({ helperId: id }))).toContain('Only the office')
    await desk.api.helpers.unblock({ helperId: id })
    expect((await guard.api.helpers.checkIn({ code })).already).toBe(false)
    const said = await w.db.select({ summary: schema.auditLog.summary }).from(schema.auditLog).where(eq(schema.auditLog.entityId, id)).orderBy(schema.auditLog.createdAt)
    expect(said.map((s) => s.summary)).toEqual([
      'Suresh registered Sunita Devi, house help',
      'Suresh stopped Sunita Devi from coming in: Theft reported on 28 December',
      'Pooja let Sunita Devi come in again. They had been stopped for: Theft reported on 28 December',
    ])
  })
  it('cannot be got round with a new card, and does not tell the flat why', async () => {
    const { id, code } = await register({ phone: '9811122233', unitIds: [a101] })
    await guard.api.helpers.block({ helperId: id, reason: 'Theft reported' })
    expect(await message(register({ name: 'Sunny', phone: '9811122233' }))).toContain('Sunita Devi is not allowed in: Theft reported')
    const [mine] = (await meera.api.helpers.mine({})).items
    expect(mine).toMatchObject({ status: 'blocked' })
    expect(JSON.stringify(mine)).not.toContain('Theft')
    expect(await message(arun.api.helpers.link({ unitId: a102, code }))).toBe('Sunita Devi is not allowed in at the moment. Please ask the office.')
  })
})

describe('today at the gate', () => {
  it('sorts helpers into inside, gone and still expected', async () => {
    const early = await register({ name: 'Sunita', unitIds: [a101] })
    const gone = await register({ name: 'Raju', kind: 'driver', unitIds: [a101] })
    const late = await register({ name: 'Kamla', kind: 'cook', unitIds: [a102] })
    const later = await register({ name: 'Leela', kind: 'nurse', unitIds: [a102] })
    await register({ name: 'Works nowhere yet' })
    await arun.api.helpers.link({ unitId: a102, code: later.code, usualAt: '20:00' })
    await arun.api.helpers.link({ unitId: a102, code: late.code, usualAt: '17:30' })
    await guard.api.helpers.checkIn({ code: gone.code })
    w.later(MINUTE)
    await guard.api.helpers.checkIn({ code: early.code, gate: 'Back gate' })
    await guard.api.helpers.checkOut({ code: gone.code })
    const today = await guard.api.helpers.today()
    expect(today.inside).toMatchObject([{ name: 'Sunita', gate: 'Back gate', flats: ['A-101'], outAt: null }])
    expect(today.left).toMatchObject([{ name: 'Raju', outAt: w.clock }])
    expect(today.expected).toMatchObject([{ name: 'Kamla', usualAt: '17:30' }, { name: 'Leela', usualAt: '20:00' }])
    expect(today).toMatchObject({ counts: { inside: 1, left: 1 }, more: { inside: false, left: false, expected: false } })
  })
  it('says when there are more than it shows', async () => {
    const many = Array.from({ length: 401 }, (_, i) => ({ id: `${soc.id}_${i}`, societyId: soc.id, name: `Helper ${i}`, kind: 'maid' as const, code: String(100_000 + i) }))
    await w.db.insert(schema.helpers).values(many)
    await w.db.insert(schema.helperUnits).values(many.map((h) => ({ id: `u${h.id}`, helperId: h.id, unitId: a101 })))
    await w.db.insert(schema.helperLogs).values(many.slice(0, 201).map((h, i) => ({ id: `l${h.id}`, societyId: soc.id, helperId: h.id, day: '2026-12-30', inAt: new Date(w.clock.getTime() - i * MINUTE) })))
    const today = await guard.api.helpers.today()
    expect(today).toMatchObject({ counts: { inside: 201, left: 0 }, more: { inside: true, left: false, expected: false } })
    expect([today.inside.length, today.expected.length]).toEqual([200, 200])
    expect(today.inside[0]!.name).toBe('Helper 0')
    expect(await guard.api.helpers.list({})).toMatchObject({ more: true })
    expect(await guard.api.helpers.list({ search: 'helper 40' })).toMatchObject({ more: false, items: [{ name: 'Helper 40' }, { name: 'Helper 400' }] })
  })
  it('is empty before anyone is registered', async () => {
    expect(await guard.api.helpers.today()).toEqual({ counts: { inside: 0, left: 0 }, inside: [], left: [], expected: [], more: { inside: false, left: false, expected: false } })
    expect(await meera.api.helpers.mine({})).toEqual({ month: '2026-12', items: [] })
  })
})

describe('a flat and its helpers', () => {
  it('links with the code on the card, and lets them go', async () => {
    const { id, code } = await register({ phone: '9811122233' })
    expect(await message(meera.api.helpers.link({ unitId: a101, code: '000000' }))).toContain('No helper has this code')
    expect(await meera.api.helpers.link({ unitId: a101, code, usualAt: '07:30' })).toMatchObject({ helperId: id, name: 'Sunita Devi', verifiedOn: null })
    await meera.api.helpers.link({ unitId: a101, code, usualAt: '08:00' })
    const { items } = await meera.api.helpers.mine({})
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ usualAt: '08:00', phone: '9811122233', state: 'not_come', rating: { average: null, count: 0, mine: null } })
    // A new time does not need the card again.
    await meera.api.helpers.retime({ linkId: items[0]!.linkId, usualAt: '09:15' })
    expect((await meera.api.helpers.mine({})).items[0]).toMatchObject({ usualAt: '09:15' })
    await meera.api.helpers.unlink({ linkId: items[0]!.linkId })
    expect((await meera.api.helpers.mine({})).items).toHaveLength(0)
    await guard.api.helpers.checkIn({ code })
    expect(await inbox(meera)).toHaveLength(0)
  })

  it('stops anyone guessing codes', async () => {
    for (let i = 0; i < 20; i++) await message(meera.api.helpers.link({ unitId: a101, code: '000000' }))
    expect(await message(meera.api.helpers.link({ unitId: a101, code: '000000' }))).toContain('Too many tries')
  })

  it('lists the days they came in a month, with every coming and going', async () => {
    at('2026-11-30T08:00')
    const { id, code } = await register({ unitIds: [a101] })
    await guard.api.helpers.checkIn({ code })
    at('2026-12-01T07:30')
    await guard.api.helpers.checkIn({ code })
    at('2026-12-01T09:00')
    await guard.api.helpers.checkOut({ code })
    at('2026-12-01T18:00')
    await guard.api.helpers.checkIn({ code })
    at('2026-12-01T19:00')
    await guard.api.helpers.checkOut({ code })
    at('2026-12-03T00:10')
    await guard.api.helpers.checkIn({ code })
    const { month, items } = await meera.api.helpers.mine({})
    expect(month).toBe('2026-12')
    expect(items[0]!.days).toEqual([
      {
        day: '2026-12-01',
        times: [
          { inAt: new Date('2026-12-01T07:30+05:30'), outAt: new Date('2026-12-01T09:00+05:30') },
          { inAt: new Date('2026-12-01T18:00+05:30'), outAt: new Date('2026-12-01T19:00+05:30') },
        ],
      },
      { day: '2026-12-03', times: [{ inAt: w.clock, outAt: null }] },
    ])
    expect((await meera.api.helpers.mine({ month: '2026-11' })).items[0]!.days.map((d) => d.day)).toEqual(['2026-11-30'])
    expect((await desk.api.helpers.attendance({ helperId: id, month: '2026-12' })).days).toHaveLength(2)
    expect(await message(meera.api.helpers.mine({ month: '2026-13' }))).toContain('Pick a month')
  })

  it('shows an average only once five flats have rated, one rating to a flat', async () => {
    const { code } = await register()
    const people = [meera, arun]
    for (const u of soc.units.slice(2)) people.push(await w.person('resident', soc.id, { unitIds: [u.id] }))
    const rate = async (p: Person, unitId: string, stars: number) => {
      await p.api.helpers.link({ unitId, code })
      return p.api.helpers.rate({ linkId: (await p.api.helpers.mine({})).items[0]!.linkId, stars, review: stars < 4 ? 'Often late' : '' })
    }
    for (const [i, p] of people.slice(0, 4).entries()) expect(await rate(p, soc.units[i]!.id, 4)).toMatchObject({ average: null, count: i + 1 })
    await rate(meera, a101, 5)
    expect((await meera.api.helpers.mine({})).items[0]!.rating).toEqual({ average: null, count: 4, mine: 5, review: '' })
    expect(await rate(people[4]!, soc.units[4]!.id, 2)).toMatchObject({ average: 3.8, count: 5, mine: 2, review: 'Often late' })
    expect((await guard.api.helpers.list({})).items[0]!.rating).toEqual({ average: 3.8, count: 5 })
    expect(await message(rate(people[5]!, soc.units[5]!.id, 6))).toContain('one to five')
  })

  it('starts afresh when a flat takes a helper back', async () => {
    const { code } = await register({ unitIds: [a101] })
    const link = async () => (await meera.api.helpers.mine({})).items[0]!
    await meera.api.helpers.rate({ linkId: (await link()).linkId, stars: 2, review: 'Careless' })
    await meera.api.helpers.link({ unitId: a101, code })
    expect((await link()).rating).toMatchObject({ mine: 2, review: 'Careless' })
    await meera.api.helpers.unlink({ linkId: (await link()).linkId })
    await meera.api.helpers.link({ unitId: a101, code })
    expect((await link()).rating).toMatchObject({ mine: null, review: '', count: 0 })
  })
})

describe('who may do what', () => {
  it('keeps one flat out of another flat’s helpers', async () => {
    const { id, code } = await register({ unitIds: [a101] })
    const { linkId } = (await meera.api.helpers.mine({})).items[0]!
    expect((await arun.api.helpers.mine({})).items).toHaveLength(0)
    expect(await message(arun.api.helpers.unlink({ linkId }))).toBe('We could not find that helper.')
    expect(await message(arun.api.helpers.retime({ linkId, usualAt: '' }))).toBe('We could not find that helper.')
    expect(await message(arun.api.helpers.rate({ linkId, stars: 1 }))).toBe('We could not find that helper.')
    expect(await message(arun.api.helpers.attendance({ helperId: id, month: '2026-12' }))).toBe('We could not find that helper.')
    expect(await message(arun.api.helpers.link({ unitId: a101, code }))).toBe('We could not find that flat.')
  })
  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const outsider = await w.person('guard', other.id)
    const { id, code } = await register({ unitIds: [a101] })
    expect((await outsider.api.helpers.list({})).items).toHaveLength(0)
    expect((await outsider.api.helpers.today()).expected).toHaveLength(0)
    expect(await message(outsider.api.helpers.checkIn({ code }))).toContain('No helper has this code')
    const theirs = outsider.api.helpers
    const calls = [theirs.checkIn({ helperId: id }), theirs.checkOut({ helperId: id }), theirs.block({ helperId: id, reason: 'x y' }), theirs.save({ id, name: 'Not mine', kind: 'maid' }), theirs.attendance({ helperId: id, month: '2026-12' })]
    for (const answer of await Promise.all(calls.map(message))) expect(answer).toBe('We could not find that helper.')
    expect(await message(outsider.api.helpers.save({ name: 'Ravi', kind: 'driver', unitIds: [a101] }))).toBe('We could not find that flat.')
    expect((await outsider.api.helpers.list({})).items).toHaveLength(0)
  })
  it('refuses roles with no business here', async () => {
    const plumber = await w.person('technician', soc.id)
    expect(await message(plumber.api.helpers.list({}))).toBe('Your role does not allow this.')
    expect(await message(meera.api.helpers.checkIn({ code: '123456' }))).toBe('Your role does not allow this.')
    expect(await message(guard.api.helpers.link({ unitId: a101, code: '123456' }))).toBe('Your role does not allow this.')
    expect(await plumber.api.helpers.mine({})).toMatchObject({ items: [] })
  })
  it('gives a resident who is still waiting for approval nothing', async () => {
    const newcomer = await w.person('resident', soc.id, { unitIds: [a101], status: 'pending' })
    const { code } = await register({ unitIds: [a101] })
    for (const call of [() => newcomer.api.helpers.mine({}), () => newcomer.api.helpers.link({ unitId: a101, code })]) expect(await message(call())).toBe('The office has to confirm your flat first.')
  })
  it('keeps the record when a helper has worked for a month and a flat changes hands', async () => {
    const { id, code } = await register({ unitIds: [a101] })
    await guard.api.helpers.checkIn({ code })
    w.later(DAY)
    const [who] = await w.db.select({ id: schema.residents.id }).from(schema.residents).where(eq(schema.residents.userId, meera.userId))
    await desk.api.people.moveOut({ unitId: a101, residentIds: [who!.id] })
    const next = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [a101], relation: 'tenant' })
    expect((await next.api.helpers.mine({})).items).toHaveLength(0)
    await guard.api.helpers.checkIn({ code })
    expect(await inbox(next)).toHaveLength(0)
    expect((await desk.api.helpers.attendance({ helperId: id, month: '2026-12' })).days).toHaveLength(2)
  })
})
