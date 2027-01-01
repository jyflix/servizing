import { and, eq, isNull } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { DAY, HOUR } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'

type Person = Awaited<ReturnType<World['person']>>
let w: World
let soc: Awaited<ReturnType<World['society']>>
let desk: Person
let admin: Person
let guard: Person
let meera: Person
let a101: string
let a102: string
let a201: string

/** What each of several calls is refused with. */
const refusals = (calls: Promise<unknown>[]) => Promise.all(calls.map(message))
/** Numbers nobody in any other test has. */
let seq = 0
const newPhone = () => `98765${String(++seq).padStart(5, '0')}`

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  a101 = soc.units[0]!.id
  a102 = soc.units[1]!.id
  a201 = soc.units[2]!.id
  desk = await w.person('helpdesk', soc.id, { name: 'Pooja' })
  admin = await w.person('admin', soc.id, { name: 'Farah' })
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  meera = await w.person('resident', soc.id, { name: 'Meera Krishnan', unitIds: [a101] })
  w.events.length = 0
})

const add = (over: Partial<Parameters<typeof desk.api.people.addResident>[0]> = {}) => desk.api.people.addResident({ unitId: a102, name: 'Kavya Rao', phone: newPhone(), relation: 'tenant', ...over })
const flat = (unitId = a101) => desk.api.people.flat({ unitId })
const accountOf = async (phone: string) => (await w.db.select().from(schema.users).where(eq(schema.users.phone, phone)))[0]
/** Signs in with a code, as anyone who owns the number can. */
const signIn = async (phone: string) => {
  w.platform.revealCodes = true
  const anyone = await w.as(null)
  const { shown } = await anyone.auth.requestCode({ phone })
  return w.as((await anyone.auth.verifyCode({ phone, code: shown! })).token)
}
const residentId = async (p: Person, unitId = a101) => (await w.db.select({ id: schema.residents.id }).from(schema.residents).where(and(eq(schema.residents.userId, p.userId), eq(schema.residents.unitId, unitId))))[0]!.id
const inbox = async (p: Person) => (await p.api.me.notifications({})).items.map((n) => n.title)
const said = async (action: string) => (await w.db.select({ s: schema.auditLog.summary }).from(schema.auditLog).where(and(eq(schema.auditLog.societyId, soc.id), eq(schema.auditLog.action, action)))).map((r) => r.s)
const pass = (p: Person, unitId: string) => p.api.gate.createPass({ unitId, kind: 'guest', name: 'Priya', validFrom: w.clock, validTo: new Date(w.clock.getTime() + 6 * HOUR) })

describe('the flats', () => {
  it('lists every flat with who lives there', async () => {
    await add({ name: 'Dev Krishnan', unitId: a101, relation: 'family' })
    const flats = await desk.api.people.flats()
    expect(flats.map((u) => u.label)).toEqual(['A-101', 'A-102', 'A-201', 'A-202', 'A-301', 'A-302'])
    expect(flats[0]).toMatchObject({ tower: 'A', floor: 1, place: 1, occupancy: 'owner', people: 2, onApp: true, primary: { name: 'Meera Krishnan', phone: meera.phone } })
    expect(flats[1]).toMatchObject({ people: 0, primary: null, onApp: false })
    expect((await guard.api.people.flats())[0]!.primary!.phone).toBe(`98xxxxxx${meera.phone.slice(8)}`)
  })

  it('shows one flat in full, and to each role only what it needs', async () => {
    await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'hr 26 ck 4821', model: 'Swift', colour: 'White' })
    await guard.api.helpers.save({ name: 'Sunita', kind: 'maid', phone: '9811122233', unitIds: [a101] })
    await pass(meera, a101)
    const at = { respondBy: w.clock, resolveBy: w.clock }
    await w.db.insert(schema.tickets).values([
      { id: newId('tkt'), societyId: soc.id, number: 1, unitId: a101, category: 'plumbing', title: 'Leaking tap', status: 'on_hold', raisedBy: meera.userId, closeCode: '1234', assigneeId: desk.userId, ...at },
      { id: newId('tkt'), societyId: soc.id, number: 2, unitId: a101, category: 'plumbing', title: 'Old one', status: 'closed', raisedBy: meera.userId, closeCode: '1234', ...at },
    ])
    const bill = { societyId: soc.id, unitId: a101, issuedOn: '2026-12-01', lines: [], subtotalPaise: 5000_00, totalPaise: 5000_00 }
    await w.db.insert(schema.invoices).values([
      { ...bill, id: newId('inv'), number: 'GUL/1', period: '2026-11', title: 'November', dueOn: '2026-12-10' },
      { ...bill, id: newId('inv'), number: 'GUL/2', period: '2026-12', title: 'December', dueOn: '2027-01-10' },
    ])

    const seen = await admin.api.people.flat({ unitId: a101 })
    expect(seen).toMatchObject({
      label: 'A-101', tower: 'A', areaSqft: 1000,
      people: [{ name: 'Meera Krishnan', phone: meera.phone, relation: 'owner', primary: true, onApp: true }],
      vehicles: [{ number: 'HR26CK4821', model: 'Swift' }],
      helpers: [{ name: 'Sunita', phone: '9811122233', state: 'not_come', verifiedOn: null }],
      passes: [{ name: 'Priya', by: 'Meera Krishnan', uses: 0, maxUses: 1 }],
      tickets: [{ number: 1, title: 'Leaking tap', unit: 'A-101', assignee: { name: 'Pooja', phone: desk.phone }, dueAt: w.clock }],
      dues: { bills: 2, oldestDueOn: '2026-12-10', daysLate: 20, advancePaise: 0 },
    })
    expect(seen.dues!.outstandingPaise - seen.dues!.overduePaise).toBe(5000_00)
    expect(seen.passes![0]).not.toHaveProperty('code')
    expect(seen.more).toEqual({ past: false, passes: false, tickets: false })
    await w.db.insert(schema.residents).values(Array.from({ length: 21 }, (_, i) => ({ id: newId('res'), societyId: soc.id, unitId: a101, name: `Left ${i}`, relation: 'family' as const, status: 'moved_out' as const, movedOutOn: `2026-11-${String(i + 1).padStart(2, '0')}` })))
    const later = await flat()
    expect(later.past).toHaveLength(20)
    expect(later).toMatchObject({ more: { past: true } })

    const atGate = await guard.api.people.flat({ unitId: a101 })
    expect(atGate).toMatchObject({ dues: null, tickets: null, people: [{ phone: `98xxxxxx${meera.phone.slice(8)}` }], helpers: [{ phone: '98xxxxxx33' }], passes: [{ name: 'Priya' }] })
    const accounts = await (await w.person('accountant', soc.id)).api.people.flat({ unitId: a101 })
    expect(accounts).toMatchObject({ dues: { bills: 2 }, tickets: null, passes: null })
    const helpdesk = await flat()
    expect(helpdesk).toMatchObject({ dues: null, tickets: [{ number: 1 }] })
  })

  it('finds a flat, a person or a car the way people say it', async () => {
    await desk.api.people.saveVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821', slot: 'B1-14' })
    const find = (query: string) => desk.api.people.search({ query })
    for (const typed of ['A-101', 'a101', 'a 101', '101', 'flat 101', '101 A', 'फ्लैट ए १०१']) expect((await find(typed)).flats[0], typed).toMatchObject({ unit: 'A-101', unitId: a101, main: 'Meera Krishnan' })
    for (const elsewhere of ['लिफ्ट 1', 'गेट 1', 'A-101 के बाहर']) expect((await find(elsewhere)).flats, elsewhere).toEqual([])
    expect((await find('krish')).people).toMatchObject([{ name: 'Meera Krishnan', unit: 'A-101', relation: 'owner', phone: meera.phone }])
    expect((await find(meera.phone.slice(4))).people).toHaveLength(1)
    expect((await find('ck 4821')).vehicles).toMatchObject([{ number: 'HR26CK4821', unit: 'A-101', slot: 'B1-14' }])
    expect(await find('zz')).toEqual({ flats: [], people: [], vehicles: [], more: false })
    expect(await message(find('a'))).toContain('at least two')
    expect(await find('%%')).toMatchObject({ flats: [], people: [] })
  })

  it('never lets a guard work out a hidden number from part of it', async () => {
    const find = async (query: string) => (await guard.api.people.search({ query })).people
    expect(await find(meera.phone.slice(0, 6))).toHaveLength(0)
    expect(await find(meera.phone.slice(4))).toHaveLength(0)
    expect(await find(`+91 ${meera.phone}`)).toMatchObject([{ name: 'Meera Krishnan', phone: `98xxxxxx${meera.phone.slice(8)}` }])
  })

  it('lets the office set the phone to call, and only the admin the size that bills are worked out from', async () => {
    const save = (who: Person, over = {}) => who.api.people.saveFlat({ unitId: a101, layout: '3 BHK', areaSqft: 1000, callFirst: false, ...over })
    await save(desk, { homePhone: '9811100099', callFirst: true })
    await save(desk)
    expect(await flat()).toMatchObject({ layout: '3 BHK', homePhone: '9811100099', callFirst: false })
    expect((await guard.api.people.flat({ unitId: a101 })).homePhone).toBe('98xxxxxx99')
    expect(await message(save(desk, { homePhone: '', callFirst: true }))).toBe('Add the phone the guard should call.')
    expect(await message(save(desk, { areaSqft: 1240 }))).toContain('only the society admin')
    await save(admin, { areaSqft: 1240 })
    expect((await flat()).areaSqft).toBe(1240)
    expect((await said('flat.save')).at(-1)).toBe("Farah changed A-101's details: 1000 sq ft is now 1240 sq ft, from the next bill")
  })
})

describe('asking to join a flat', () => {
  const newcomer = async (over: Parameters<World['person']>[2] = {}) => {
    const p = await w.person('resident', soc.id, { name: 'Kavya Rao', unitIds: [a102], relation: 'tenant', status: 'pending', ...over })
    return { ...p, id: await residentId(p, over?.unitIds?.[0] ?? a102) }
  }

  it('shows who is waiting, for how long, and who is in the flat now', async () => {
    const { id, phone } = await newcomer({ unitIds: [a101] })
    w.later(3 * HOUR)
    expect(await desk.api.people.requests()).toMatchObject({ more: false, items: [{ id, name: 'Kavya Rao', phone, relation: 'tenant', unit: 'A-101', waitingMs: 3 * HOUR, there: [{ name: 'Meera Krishnan', relation: 'owner' }] }] })
    expect((await flat()).waiting).toMatchObject([{ name: 'Kavya Rao' }])
    expect((await guard.api.people.flat({ unitId: a101 })).waiting).toEqual([])
  })

  it('opens the flat on approval, sets who lives there and tells them', async () => {
    const kavya = await newcomer()
    expect(await desk.api.people.decideRequest({ residentId: kavya.id, answer: 'approve' })).toEqual({ name: 'Kavya Rao', unit: 'A-102', letBy: [] })
    expect(await flat(a102)).toMatchObject({ occupancy: 'tenant', waiting: [], people: [{ id: kavya.id, primary: true, movedInOn: '2026-12-30' }] })
    expect(await inbox(kavya)).toEqual(['Welcome to GUL Greens'])
    expect(w.events.some((e) => e.type === 'refresh' && e.touch.includes('me') && e.to?.userIds?.includes(kavya.userId))).toBe(true)
    expect(await kavya.api.gate.rules({ unitId: a102 })).toMatchObject({ delivery: 'ask' })
    expect(await message(desk.api.people.decideRequest({ residentId: kavya.id, answer: 'approve' }))).toBe('This request has already been answered.')
    expect(await said('people.approve')).toEqual(['Pooja approved Kavya Rao for A-102 as a tenant'])
  })

  it('needs a reason to turn someone down, passes it on, and leaves them with nothing', async () => {
    const kavya = await newcomer()
    expect(await message(desk.api.people.decideRequest({ residentId: kavya.id, answer: 'reject' }))).toContain('Say why')
    await desk.api.people.decideRequest({ residentId: kavya.id, answer: 'reject', reason: 'Please bring the rent agreement to the office.' })
    expect((await kavya.api.me.notifications({})).items[0]).toMatchObject({ title: 'We could not link you to A-102', body: 'Please bring the rent agreement to the office.' })
    expect(await kavya.api.me.get()).toMatchObject({ active: null, hats: [], homes: [] })
    expect((await desk.api.people.requests()).items).toHaveLength(0)
    expect((await flat(a102)).past).toHaveLength(0)
    expect(await message(desk.api.people.decideRequest({ residentId: kavya.id, answer: 'approve' }))).toContain('may have answered it already')
  })

  it('takes one answer when two people decide at once', async () => {
    const kavya = await newcomer()
    const answers = await Promise.allSettled([desk.api.people.decideRequest({ residentId: kavya.id, answer: 'approve' }), admin.api.people.decideRequest({ residentId: kavya.id, answer: 'reject', reason: 'Not known here' })])
    expect(answers.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
  })

  it('takes the request off the list either way, and only a yes gives a role', async () => {
    for (const answer of ['approve', 'reject'] as const) {
      const kavya = await newcomer()
      expect((await desk.api.people.requests()).items).toHaveLength(1)
      await desk.api.people.decideRequest({ residentId: kavya.id, answer, reason: 'Not known here' })
      expect((await desk.api.people.requests()).items).toHaveLength(0)
      expect((await flat(a102)).people).toHaveLength(1)
      expect((await kavya.api.me.get()).hats).toHaveLength(answer === 'approve' ? 1 : 0)
    }
  })

  it('joins the request to someone already listed without a phone', async () => {
    const { id } = await add({ unitId: a101, name: 'Dev Krishnan', phone: '', relation: 'family', child: true })
    const dev = await newcomer({ name: 'dev krishnan', unitIds: [a101], relation: 'family' })
    await desk.api.people.decideRequest({ residentId: dev.id, answer: 'approve' })
    expect((await flat()).people).toMatchObject([{ name: 'Meera Krishnan' }, { id, name: 'Dev Krishnan', phone: dev.phone, child: true, onApp: true }])
    expect((await dev.api.people.myHome())[0]!.people).toHaveLength(2)
  })
})

describe('adding people', () => {
  it('lists someone without a phone, and gives someone with one a way in', async () => {
    await add({ name: 'Aarav Rao', phone: '', relation: 'family', child: true })
    const phone = newPhone()
    expect(await add({ phone })).toMatchObject({ name: 'Kavya Rao', unit: 'A-102', already: false, letBy: [] })
    expect(await flat(a102)).toMatchObject({ occupancy: 'tenant', people: [{ name: 'Kavya Rao', primary: true, onApp: false }, { name: 'Aarav Rao', phone: null, child: true, primary: false }] })
    const kavya = await signIn(phone)
    expect(await kavya.me.get()).toMatchObject({ user: { name: 'Kavya Rao' }, active: { role: 'resident' }, homes: [{ label: 'A-102', status: 'active' }] })
    expect((await kavya.me.notifications({})).items[0]!.title).toBe('Welcome to GUL Greens')
    expect((await flat(a102)).people[0]!.onApp).toBe(true)
  })

  it('never makes two accounts for one phone, even when two desks add it at the same moment', async () => {
    const phone = newPhone()
    await Promise.all([add({ phone, unitId: a102, relation: 'owner' }), add({ phone, unitId: a201, relation: 'owner' })])
    expect(await w.db.select().from(schema.users).where(eq(schema.users.phone, phone))).toHaveLength(1)
    const both = await signIn(phone)
    expect((await both.me.get()).homes.map((h) => h.label).sort()).toEqual(['A-102', 'A-201'])
    expect((await both.me.get()).hats).toHaveLength(1)
    // Someone who has proved a number but never said who they are gets the name the office knows.
    const nameless = newPhone()
    const visitor = await signIn(nameless)
    await add({ phone: nameless, unitId: a201, name: 'Nita Shah', relation: 'family' })
    expect((await visitor.me.get()).user.name).toBe('Nita Shah')
    // The guard keeps his own name and his own hat, and gains a flat.
    await add({ phone: guard.phone, unitId: a201, name: 'S. Yadav', relation: 'family' })
    expect((await guard.api.me.get()).hats.map((h) => h.role).sort()).toEqual(['guard', 'resident'])
    expect((await accountOf(guard.phone))!.name).toBe('Suresh')
  })

  it('lists nobody twice, and explains a shared number', async () => {
    expect(await message(add({ unitId: a101, name: 'Meera  krishnan', phone: meera.phone, relation: 'owner' }))).toBe('Meera Krishnan is already listed in A-101.')
    expect(await message(add({ unitId: a101, name: 'Mr Krishnan', phone: meera.phone, relation: 'family' }))).toBe('Meera Krishnan already has this number in A-101. Leave it blank for anyone who shares it.')
    expect(await message(add({ unitId: a101, name: 'Meera Krishnan', phone: '', relation: 'family' }))).toBe('Meera Krishnan is already listed in A-101.')
    const twice = await Promise.allSettled([add({ name: 'Aarav', phone: '', relation: 'family' }), add({ name: 'Aarav', phone: '', relation: 'family' })])
    expect(twice.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    const phone = newPhone()
    expect(await add({ name: 'Aarav', phone, relation: 'family' })).toMatchObject({ already: true })
    expect((await flat(a102)).people).toMatchObject([{ name: 'Aarav', phone }])
  })

  it('hands the gate to a tenant and leaves the owner the bills', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev Krishnan', unitIds: [a101], relation: 'family' })
    await meera.api.gate.setRules({ unitId: a101, delivery: 'allow', cab: 'ask', homePhone: '9811100001', callFirst: true })
    await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' })
    await guard.api.helpers.save({ name: 'Sunita', kind: 'maid', unitIds: [a101] })
    const guest = await pass(meera, a101)
    const phone = newPhone()

    expect(await add({ unitId: a101, phone })).toMatchObject({ letBy: ['Meera Krishnan', 'Dev Krishnan'] })
    expect(await admin.api.people.flat({ unitId: a101 })).toMatchObject({ occupancy: 'tenant', homePhone: '', callFirst: false, vehicles: [], helpers: [], passes: [], people: [{ name: 'Kavya Rao', primary: true, livesHere: true }, { name: 'Meera Krishnan', primary: false, livesHere: false }, { livesHere: false }] })
    expect((await guard.api.gate.checkCode({ code: guest.code })).problem).toContain('cancelled')
    expect((await inbox(meera))[0]).toBe('A-101 is now let to Kavya Rao')
    expect(await inbox(dev)).toHaveLength(1)
    expect((await (await signIn(phone)).gate.rules({ unitId: a101 })).delivery).toBe('ask')
    expect(await message(meera.api.gate.rules({ unitId: a101 }))).toBe('We could not find that flat.')
    expect((await meera.api.me.get()).homes).toHaveLength(1)
    expect((await desk.api.people.flats())[0]).toMatchObject({ people: 1, primary: { name: 'Kavya Rao' } })
    expect(await said('vehicle.remove')).toEqual(['The household has left A-101, so 1 vehicle came off its list'])
  })

  it('takes an owner of a let flat as someone who lives elsewhere, unless told otherwise', async () => {
    await add()
    const phone = newPhone()
    expect(await add({ name: 'Arun Gupta', relation: 'owner', phone })).toMatchObject({ letBy: ['Arun Gupta'] })
    expect((await (await signIn(phone)).me.notifications({})).items.map((n) => n.title).sort()).toEqual(['A-102 is now let to Kavya Rao', 'Welcome to GUL Greens'])
    expect(await add({ name: 'Nita Gupta', relation: 'owner', livesHere: true })).toMatchObject({ letBy: [] })
    expect(await flat(a102)).toMatchObject({ occupancy: 'owner', people: [{ name: 'Kavya Rao' }, { name: 'Nita Gupta', livesHere: true }, { name: 'Arun Gupta', livesHere: false }] })
  })

  it('keeps one main contact, always an adult who lives there', async () => {
    await add({ name: 'Aarav Rao', phone: '', relation: 'family', child: true })
    await add({ name: 'Nani', phone: '', relation: 'family', senior: true })
    expect((await flat(a102)).people.map((p) => [p.name, p.primary])).toEqual([['Nani', true], ['Aarav Rao', false]])
    await add({ primary: true })
    expect((await flat(a102)).people.filter((p) => p.primary).map((p) => p.name)).toEqual(['Kavya Rao'])
    expect(await message(add({ name: 'Baby', phone: '', child: true, primary: true, relation: 'family' }))).toContain('must be an adult')
    expect(await message(add({ livesHere: false }))).toContain('A tenant lives in the flat')
    expect(await message(add({ phone: '12345' }))).toContain('10-digit mobile number')
    expect(await message(add({ name: ' ' }))).toContain('Enter a name.')
  })
})

describe('changing someone’s details', () => {
  it('moves the sign-in when the phone number changes', async () => {
    const [old, fresh] = [newPhone(), newPhone()]
    const { id } = await add({ phone: old })
    const before = await signIn(old)
    await desk.api.people.updateResident({ residentId: id, phone: fresh, senior: true })
    expect(await message(before.people.myHome())).toContain('no longer have access')
    expect((await (await signIn(fresh)).people.myHome())[0]!.people).toMatchObject([{ name: 'Kavya Rao', phone: fresh, senior: true, isMe: true }])
    await desk.api.people.updateResident({ residentId: id, phone: '' })
    expect((await flat(a102)).people).toMatchObject([{ name: 'Kavya Rao', phone: null, onApp: false }])
    expect(await said('people.update')).toEqual(['Pooja changed Kavya Rao in A-102: mobile number, senior', 'Pooja changed Kavya Rao in A-102: mobile number'])
    await add({ name: 'Rohan Rao', phone: fresh, relation: 'family' })
    expect(await message(desk.api.people.updateResident({ residentId: id, phone: fresh }))).toBe('Rohan Rao already has this number in A-102.')
  })

  it('answers a waiting request from the same number', async () => {
    const { id } = await add({ phone: '' })
    const kavya = await w.person('resident', soc.id, { name: 'K Rao', unitIds: [a102], status: 'pending' })
    await desk.api.people.updateResident({ residentId: id, phone: kavya.phone })
    expect((await desk.api.people.requests()).items).toHaveLength(0)
    expect((await kavya.api.people.myHome())[0]).toMatchObject({ label: 'A-102', people: [{ name: 'Kavya Rao' }] })
  })

  it('corrects the name everywhere, but not one the person chose or is known by elsewhere', async () => {
    const name = async (p: Person) => (await p.api.me.get()).user.name
    const id = await residentId(meera)
    await desk.api.people.updateResident({ residentId: id, name: 'Meera Krishnan Iyer' })
    expect(await name(meera)).toBe('Meera Krishnan Iyer')
    await meera.api.me.update({ name: 'Meera' })
    await desk.api.people.updateResident({ residentId: id, name: 'M. Krishnan' })
    expect(await name(meera)).toBe('Meera')

    const other = await w.society('NEE')
    const both = await w.person('admin', other.id, { name: 'Arun Gupta' })
    const { id: here } = await add({ name: 'Arun Gupta', phone: both.phone, relation: 'owner' })
    await desk.api.people.updateResident({ residentId: here, name: 'Someone Else' })
    expect(await name(both)).toBe('Arun Gupta')
  })

  it('follows who the flat belongs to and who speaks for it', async () => {
    const { id } = await add({ unitId: a101, name: 'Dev', phone: '', relation: 'family' })
    await desk.api.people.updateResident({ residentId: id, primary: true })
    expect((await flat()).people.map((p) => [p.name, p.primary])).toEqual([['Dev', true], ['Meera Krishnan', false]])
    await desk.api.people.updateResident({ residentId: id, livesHere: false })
    expect((await flat()).people[0]).toMatchObject({ name: 'Meera Krishnan', primary: true })
    expect(await message(desk.api.people.updateResident({ residentId: id, primary: true }))).toContain('lives in the flat')
    // She was entered as the owner, but rents it.
    await desk.api.people.updateResident({ residentId: await residentId(meera), relation: 'tenant' })
    expect(await flat()).toMatchObject({ occupancy: 'tenant' })
    // An owner may move out of a flat and keep it.
    await desk.api.people.updateResident({ residentId: await residentId(meera), relation: 'owner', livesHere: false })
    expect(await flat()).toMatchObject({ occupancy: 'vacant', people: [{ name: 'Meera Krishnan', primary: true, livesHere: false }, { name: 'Dev' }] })
  })
})

describe('moving out', () => {
  it('keeps the record, empties the flat and ends everything the family could do', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev Krishnan', unitIds: [a101], relation: 'family' })
    await meera.api.gate.setRules({ unitId: a101, delivery: 'allow', cab: 'allow', homePhone: '', callFirst: false })
    await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' })
    const guest = await pass(meera, a101)
    const ids = [await residentId(meera), await residentId(dev)]
    expect(await desk.api.people.moveOut({ unitId: a101, residentIds: ids, on: '2026-12-28' })).toEqual({ unit: 'A-101', names: ['Meera Krishnan', 'Dev Krishnan'], vacant: true })

    expect(await flat()).toMatchObject({ occupancy: 'vacant', people: [], vehicles: [], past: [{ name: 'Dev Krishnan', movedOutOn: '2026-12-28' }, { name: 'Meera Krishnan', relation: 'owner' }] })
    expect((await guard.api.gate.checkCode({ code: guest.code })).problem).toBe('The resident cancelled this pass.')
    expect(await meera.api.gate.ringing()).toEqual([])
    expect(await message(meera.api.gate.history({}))).toContain('no longer have access')
    expect(await meera.api.me.get()).toMatchObject({ user: { name: 'Meera Krishnan' }, active: null, hats: [] })
    expect(w.events.some((e) => e.touch.includes('me') && e.to?.userIds?.includes(meera.userId))).toBe(true)
    expect(await said('people.move_out')).toEqual(['Pooja recorded that Meera Krishnan, Dev Krishnan moved out of A-101 on 28 Dec 2026'])

    const phone = newPhone()
    await add({ unitId: a101, phone })
    expect(await (await signIn(phone)).gate.rules({ unitId: a101 })).toMatchObject({ delivery: 'ask', cab: 'ask' })
  })

  it('takes away one flat and leaves another', async () => {
    await add({ unitId: a201, name: 'Meera Krishnan', phone: meera.phone, relation: 'owner' })
    const [here, there] = [await pass(meera, a101), await pass(meera, a201)]
    await desk.api.people.moveOut({ unitId: a101, residentIds: [await residentId(meera)] })
    expect((await meera.api.me.get()).homes.map((h) => h.label)).toEqual(['A-201'])
    expect((await guard.api.gate.checkCode({ code: here.code })).problem).toContain('cancelled')
    expect((await guard.api.gate.checkCode({ code: there.code })).problem).toBeNull()
    await desk.api.people.moveOut({ unitId: a201, residentIds: [await residentId(meera, a201)] })
    expect(await message(meera.api.people.myHome())).toContain('no longer have access')
  })

  it('ends the account when the last two flats are given up at the same moment', async () => {
    await add({ unitId: a201, name: 'Meera Krishnan', phone: meera.phone, relation: 'owner' })
    const [here, there] = [await residentId(meera), await residentId(meera, a201)]
    await Promise.all([desk.api.people.moveOut({ unitId: a101, residentIds: [here] }), admin.api.people.moveOut({ unitId: a201, residentIds: [there] })])
    expect((await meera.api.me.get()).hats).toHaveLength(0)
  })

  it('leaves no way in when a joining link is made while they are leaving', async () => {
    const id = await residentId(meera)
    const [link] = await Promise.allSettled([desk.api.people.inviteResident({ residentId: id }), admin.api.people.moveOut({ unitId: a101, residentIds: [id] })])
    expect((await meera.api.me.get()).hats).toHaveLength(0)
    if (link.status === 'fulfilled') expect(await message((await w.as(null)).auth.acceptInvite({ token: link.value.token }))).toContain('already been used or has expired')
  })

  it('keeps the account while a request for another flat is waiting', async () => {
    await w.db.insert(schema.residents).values({ id: newId('res'), societyId: soc.id, unitId: a201, userId: meera.userId, name: 'Meera Krishnan', phone: meera.phone, relation: 'owner', status: 'pending' })
    await desk.api.people.moveOut({ unitId: a101, residentIds: [await residentId(meera)] })
    expect(await meera.api.me.get()).toMatchObject({ waiting: true, homes: [{ label: 'A-201' }] })
  })

  it('lets one of a family leave without disturbing the rest', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev Krishnan', unitIds: [a101], relation: 'family' })
    await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' })
    const [hers, his] = [await pass(meera, a101), await pass(dev, a101)]
    expect((await desk.api.people.moveOut({ unitId: a101, residentIds: [await residentId(meera)] })).vacant).toBe(false)
    expect(await flat()).toMatchObject({ occupancy: 'owner', people: [{ name: 'Dev Krishnan', primary: true }], vehicles: [{ number: 'HR26CK4821' }] })
    expect((await guard.api.gate.checkCode({ code: hers.code })).problem).toBe('The resident cancelled this pass.')
    expect((await guard.api.gate.checkCode({ code: his.code })).problem).toBeNull()
  })

  it('empties a let flat when the tenant goes, though its owner stays on the books', async () => {
    await add({ unitId: a101 })
    const kavya = (await flat()).people.find((p) => p.name === 'Kavya Rao')!
    expect((await desk.api.people.moveOut({ unitId: a101, residentIds: [kavya.id] })).vacant).toBe(true)
    expect(await flat()).toMatchObject({ occupancy: 'vacant', people: [{ name: 'Meera Krishnan', livesHere: false, primary: true }] })
    await desk.api.people.updateResident({ residentId: await residentId(meera), livesHere: true })
    expect(await flat()).toMatchObject({ occupancy: 'owner' })
  })

  it('checks the day, and does it once', async () => {
    const { id } = await add({ movedInOn: '2026-12-20' })
    const go = (on?: string) => desk.api.people.moveOut({ unitId: a102, residentIds: [id], on })
    expect(await message(go('2026-12-31'))).toContain('has not come yet')
    expect(await message(go('2026-12-19'))).toContain('before they moved in')
    expect(await message(go('2026-02-31'))).toContain('Pick a date')
    expect(await message(add({ movedInOn: '2026-13-01' }))).toContain('Pick a date')
    const twice = await Promise.allSettled([go(), go()])
    expect(twice.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    expect(await message(go())).toContain('already left')
    expect(await message(desk.api.people.moveOut({ unitId: a102, residentIds: [] }))).toContain('Choose who is leaving.')
  })
})

describe('joining links', () => {
  it('signs the person in once, within a week, and the newest link is the one that works', async () => {
    const { id } = await add()
    const first = await desk.api.people.inviteResident({ residentId: id })
    const second = await desk.api.people.inviteResident({ residentId: id })
    expect(second).toMatchObject({ name: 'Kavya Rao', unit: 'A-102', society: 'GUL Greens', expiresAt: new Date(w.clock.getTime() + 7 * DAY) })
    const stored = await w.db.select().from(schema.invites).where(and(eq(schema.invites.createdBy, desk.userId), isNull(schema.invites.usedAt)))
    expect(JSON.stringify(stored)).not.toContain(second.token)
    const anyone = await w.as(null)
    expect((await anyone.auth.invite({ token: first.token })).state).toBe('expired')
    const { token } = await anyone.auth.acceptInvite({ token: second.token })
    expect((await (await w.as(token)).people.myHome())[0]!.label).toBe('A-102')
    expect(await message(anyone.auth.acceptInvite({ token: second.token }))).toContain('already been used')
    const third = await desk.api.people.inviteResident({ residentId: id })
    w.later(7 * DAY + 1)
    expect(await message(anyone.auth.acceptInvite({ token: third.token }))).toContain('expired')
  })

  it('works for anyone with a number on the list, and asks for one otherwise', async () => {
    const { id } = await add({ name: 'Aarav', phone: '', relation: 'family' })
    expect(await message(desk.api.people.inviteResident({ residentId: id }))).toBe('Add a mobile number for Aarav first.')
    const phone = newPhone()
    await w.db.update(schema.residents).set({ phone }).where(eq(schema.residents.id, id))
    const { token } = await desk.api.people.inviteResident({ residentId: id })
    const { token: session } = await (await w.as(null)).auth.acceptInvite({ token })
    expect((await (await w.as(session)).me.get()).homes).toMatchObject([{ label: 'A-102' }])
  })

  it('never opens more than the person making it may see', async () => {
    const other = await w.society('NEE')
    const boss = await w.person('hq', null, { name: 'Arjun' })
    const link = async (by: Person['api'], phone: string, unitId: string) => {
      const { id } = await desk.api.people.addResident({ unitId, name: 'Some Owner', phone, relation: 'owner' })
      return by.people.inviteResident({ residentId: id })
    }
    // The helpdesk cannot become head office, the admin or another society's anything by adding their number to a flat.
    expect(await message(link(desk.api, boss.phone, a102))).toContain('opens more than this flat')
    expect(await message(link(admin.api, (await w.person('hq', null)).phone, a102))).toContain('ask head office')
    expect(await message(link(desk.api, admin.phone, a102))).toContain('ask the society admin')
    const elsewhere = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    expect(await message(link(admin.api, elsewhere.phone, a201))).toContain('opens more than this flat')
    // Each may still help the people they are responsible for.
    expect((await link(admin.api, guard.phone, a201)).token).toHaveLength(32)
    const hq = await w.as(boss.token, soc.id)
    expect((await link(hq, (await w.person('technician', other.id)).phone, a201)).token).toHaveLength(32)

    await admin.api.people.setCommittee({ residentId: await residentId(meera), on: true })
    expect(await message(desk.api.people.inviteResident({ residentId: await residentId(meera) }))).toContain('opens more than this flat')
    expect((await admin.api.people.inviteResident({ residentId: await residentId(meera) })).token).toHaveLength(32)
  })
})

describe('a sheet of residents', () => {
  it('adds the good rows and says what is wrong with each of the others', async () => {
    const [kavya, arun] = [newPhone(), newPhone()]
    const { added, rejected } = await desk.api.people.importResidents({
      rows: [
        { flat: 'a 102', name: 'Kavya Rao', phone: `+91 ${kavya}`, relation: 'Tenant' },
        { flat: 'B-999', name: 'Nobody', phone: newPhone(), relation: 'owner' },
        { flat: 'A-102', name: 'Aarav Rao', phone: '', relation: 'Family member' },
        { flat: 'A-201', name: 'Arun Gupta', phone: '9812', relation: 'owner' },
        { flat: 'A-201', name: 'Arun Gupta', phone: Number(arun), relation: 'OWNER' },
        { flat: 'A-202', name: '', phone: newPhone(), relation: 'owner' },
        { flat: 'A-202', name: 'Nita Shah', phone: newPhone(), relation: 'cousin' },
        { flat: null, name: 'Nita Shah', phone: newPhone(), relation: 'owner' },
        { flat: 'A-101', name: 'Meera Krishnan', phone: meera.phone, relation: 'owner' },
        { flat: 'A-101', name: 'Mr Krishnan', phone: meera.phone, relation: 'family' },
        { flat: 'A-202', name: 'Nita Shah', phone: newPhone(), relation: undefined },
      ],
    })
    expect(added).toMatchObject([
      { row: 1, unit: 'A-102', name: 'Kavya Rao', phone: kavya, relation: 'tenant', already: false },
      { row: 3, unit: 'A-102', name: 'Aarav Rao', phone: null, relation: 'family' },
      { row: 5, unit: 'A-201', name: 'Arun Gupta', phone: arun, relation: 'owner' },
    ])
    expect(rejected.map((r) => [r.row, r.reason, r.already])).toEqual([
      [2, 'There is no flat B-999.', false],
      [4, '9812 is not a 10-digit mobile number.', false],
      [6, 'The name is missing.', false],
      [7, '"cousin" is not owner, tenant or family.', false],
      [8, 'The flat is missing.', false],
      [9, 'Meera Krishnan is already listed in A-101.', true],
      [10, 'Meera Krishnan already has this number in A-101. Leave it blank for anyone who shares it.', false],
      [11, 'Say if they are an owner, a tenant or family.', false],
    ])
    expect(await accountOf('9812')).toBeUndefined()
    const flats = await desk.api.people.flats()
    expect(flats.slice(1, 4)).toMatchObject([{ occupancy: 'tenant', people: 2, primary: { name: 'Kavya Rao' } }, { occupancy: 'owner', people: 1, primary: { name: 'Arun Gupta' } }, { people: 0 }])
    expect((await (await signIn(kavya)).people.myHome())[0]!.label).toBe('A-102')
    expect(await said('people.import')).toEqual(['Pooja added 3 people from a sheet'])
  })

  it('can be pasted again safely, and again with the numbers filled in', async () => {
    const rows = [{ flat: 'A-102', name: 'Kavya Rao', phone: newPhone(), relation: 'tenant' }, { flat: 'A-102', name: 'Rohan Rao', phone: '', relation: 'family' }, { flat: 'A102', name: 'rohan rao', phone: '', relation: 'family' }]
    expect((await desk.api.people.importResidents({ rows })).added).toHaveLength(2)
    const again = await desk.api.people.importResidents({ rows })
    expect(again.added).toHaveLength(0)
    expect(again.rejected.every((r) => r.already)).toBe(true)
    const both = await Promise.all([desk.api.people.importResidents({ rows }), admin.api.people.importResidents({ rows })])
    expect(both.flatMap((r) => r.added)).toHaveLength(0)
    const rohan = newPhone()
    expect((await desk.api.people.importResidents({ rows: [rows[0]!, { ...rows[1]!, phone: rohan }] })).added).toMatchObject([{ row: 2, name: 'Rohan Rao', phone: rohan, already: true }])
    expect((await flat(a102)).people).toHaveLength(2)
    expect((await (await signIn(rohan)).me.get()).homes).toHaveLength(1)
  })

  it('reads a sheet that completes itself, and one that lists the owner of a let flat', async () => {
    const [dev, phone] = [newPhone(), newPhone()]
    const { added } = await desk.api.people.importResidents({
      rows: [
        { flat: 'A-102', name: 'Dev', phone: '', relation: 'family' },
        { flat: 'A-102', name: 'Dev', phone: dev, relation: 'family' },
        { flat: 'A-201', name: 'Arun Gupta', phone, relation: 'owner' },
        { flat: 'A-201', name: 'Kavya Rao', phone: newPhone(), relation: 'tenant' },
        { flat: 'A-202', name: 'Arun Gupta', phone, relation: 'owner' },
      ],
    })
    expect(added.map((a) => a.already)).toEqual([false, true, false, false, false])
    expect((await flat(a102)).people).toMatchObject([{ name: 'Dev', phone: dev }])
    expect(await flat(a201)).toMatchObject({ occupancy: 'tenant', people: [{ name: 'Kavya Rao', primary: true }, { name: 'Arun Gupta', livesHere: false }] })
    expect((await (await signIn(phone)).me.get()).homes.map((h) => h.label)).toEqual(['A-201', 'A-202'])
    expect(await signIn(dev).then((d) => d.people.myHome())).toHaveLength(1)
  })

  it('takes five hundred rows in one go, and no more', async () => {
    const rows = Array.from({ length: 500 }, (_, i) => ({ flat: soc.units[i % 6]!.label, name: `Person ${i}`, phone: newPhone(), relation: 'family' }))
    const { added, rejected } = await desk.api.people.importResidents({ rows })
    expect([added.length, rejected.length]).toEqual([500, 0])
    expect((await flat(a102)).people.slice(0, 2).map((p) => p.name)).toEqual(['Person 1', 'Person 7'])
    expect(await message(desk.api.people.importResidents({ rows: [...rows, rows[0]!] }))).toContain('Add 500 rows at most in one go.')
    expect(await message(desk.api.people.importResidents({ rows: [] }))).toContain('There are no rows to add.')
  })

  it('asks which flat is meant when a label without its dash fits two', async () => {
    await w.db.insert(schema.units).values([{ id: newId('unt'), societyId: soc.id, towerId: soc.towerId, floor: 11, place: 1, number: '1101', label: 'A-1101' }, { id: newId('unt'), societyId: soc.id, towerId: soc.towerId, floor: 1, place: 1, number: '101', label: 'A1-101' }])
    const row = { name: 'Kavya Rao', phone: '', relation: 'owner' }
    const { added, rejected } = await desk.api.people.importResidents({ rows: [{ ...row, flat: 'A1101' }, { ...row, flat: 'a1-101' }] })
    expect(rejected.map((r) => r.reason)).toEqual(['A1101 could be A-1101 or A1-101. Write it with the dash.'])
    expect(added.map((a) => a.unit)).toEqual(['A1-101'])
  })
})

describe('vehicles', () => {
  it('belong to one flat, with a parking slot only the office can give', async () => {
    const { id } = await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR 26 CK 4821', model: 'Swift', electric: false })
    await desk.api.people.saveVehicle({ id, unitId: a101, kind: 'car', number: 'HR26CK4821', model: 'Swift', slot: 'B1-14' })
    await desk.api.people.saveVehicle({ id, unitId: a101, kind: 'car', number: 'HR26CK4821', model: 'Dzire' })
    await meera.api.people.saveMyVehicle({ id, unitId: a101, kind: 'car', number: 'HR26CK4821', model: 'Swift Dzire', colour: 'Red' })
    expect((await meera.api.people.myHome())[0]!.vehicles).toMatchObject([{ id, number: 'HR26CK4821', model: 'Swift Dzire', colour: 'Red', slot: 'B1-14' }])
    expect((await guard.api.gate.findVehicle({ query: '4821' }))[0]).toMatchObject({ unit: 'A-101', slot: 'B1-14' })

    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [a102] })
    expect(await message(arun.api.people.saveMyVehicle({ unitId: a102, kind: 'car', number: 'hr26ck4821' }))).toBe('HR 26 CK 4821 is already registered in the society. Please ask the office.')
    expect(await message(desk.api.people.saveVehicle({ unitId: a102, kind: 'car', number: 'HR26CK4821' }))).toBe('HR 26 CK 4821 is already registered to A-101.')
    expect(await message(meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' }))).toBe('HR 26 CK 4821 is already on the list.')
    expect(await message(meera.api.people.saveMyVehicle({ unitId: a101, kind: 'scooter' }))).toBe('Enter the vehicle number.')
    expect(await message(meera.api.people.saveMyVehicle({ unitId: a101, kind: 'bike', number: 'X1' }))).toContain('Check the vehicle number.')
    await meera.api.people.saveMyVehicle({ unitId: a101, kind: 'cycle', colour: 'Blue' })

    for (const answer of await refusals([arun.api.people.removeMyVehicle({ vehicleId: id }), arun.api.people.saveMyVehicle({ id, unitId: a102, kind: 'car', number: 'DL01AB1234' })])) expect(answer).toBe('We could not find that vehicle.')
    expect(await message(arun.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'DL01AB1234' }))).toBe('We could not find that flat.')
    await meera.api.people.removeMyVehicle({ vehicleId: id })
    await desk.api.people.removeVehicle({ vehicleId: (await flat()).vehicles[0]!.id })
    expect((await flat()).vehicles).toHaveLength(0)
    expect(await said('vehicle.remove')).toEqual(["Meera Krishnan took HR 26 CK 4821 off A-101's list", "Pooja took a cycle off A-101's list"])
  })
  it('are listed once however often the button is tapped, and stop at ten for a flat adding its own', async () => {
    const tap = () => meera.api.people.saveMyVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' })
    expect((await Promise.allSettled([tap(), tap()])).filter((t) => t.status === 'fulfilled')).toHaveLength(1)
    const cycles = await Promise.allSettled(Array.from({ length: 11 }, () => meera.api.people.saveMyVehicle({ unitId: a101, kind: 'cycle' })))
    expect(cycles.filter((c) => c.status === 'fulfilled')).toHaveLength(9)
    expect(await message(meera.api.people.saveMyVehicle({ unitId: a101, kind: 'cycle' }))).toContain('10 vehicles')
    await desk.api.people.saveVehicle({ unitId: a101, kind: 'cycle' })
  })
})

describe('my own flat', () => {
  it('lets a family add its own people, who can then answer the gate', async () => {
    const phone = newPhone()
    await meera.api.people.addFamily({ unitId: a101, name: 'Dev Krishnan', phone })
    await meera.api.people.addFamily({ unitId: a101, name: 'Tara', child: true })
    const [home] = await meera.api.people.myHome()
    expect(home).toMatchObject({ label: 'A-101', livesHere: true, others: [], vehicles: [] })
    expect(home!.people.map((p) => [p.name, p.isMe, p.canRemove])).toEqual([['Meera Krishnan', true, false], ['Dev Krishnan', false, true], ['Tara', false, true]])
    expect(home!.people[1]).toMatchObject({ phone, relation: 'family' })
    const [v] = await guard.api.gate.askFlat({ unitIds: [a101], kind: 'guest', name: 'Rohit' })
    const dev = await signIn(phone)
    expect((await dev.gate.decide({ visitId: v!.id, answer: 'approve' })).decidedBy).toBe('Dev Krishnan')
  })

  it('shares the history of the household with someone who joins it later', async () => {
    await desk.api.people.updateResident({ residentId: await residentId(meera), movedInOn: '2026-12-01' })
    await guard.api.gate.askFlat({ unitIds: [a101], kind: 'guest', name: 'Rohit' })
    w.later(3 * DAY)
    const phone = newPhone()
    await meera.api.people.addFamily({ unitId: a101, name: 'Dev', phone })
    expect((await (await signIn(phone)).gate.history({})).items.map((v) => v.name)).toEqual(['Rohit'])
  })

  it('lets them remove family, but not an owner, a tenant or themselves', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev Krishnan', unitIds: [a101], relation: 'family' })
    const [me, him] = [await residentId(meera), await residentId(dev)]
    expect(await message(dev.api.people.removeFamily({ residentId: me }))).toBe('Meera Krishnan is an owner here. Only the office can remove them.')
    expect(await message(dev.api.people.removeFamily({ residentId: him }))).toContain('You cannot remove yourself')
    await meera.api.people.removeFamily({ residentId: him })
    expect(await message(dev.api.people.myHome())).toContain('no longer have access')
    expect((await flat()).past).toMatchObject([{ name: 'Dev Krishnan', movedOutOn: '2026-12-30' }])
    expect(await message(meera.api.people.removeFamily({ residentId: him }))).toBe('We could not find that person.')
  })

  it('keeps an owner who has let the flat and the tenant out of each other’s family', async () => {
    const phone = newPhone()
    await add({ unitId: a101, phone })
    const kavya = await signIn(phone)
    await kavya.people.addFamily({ unitId: a101, name: 'Rohan Rao' })
    await meera.api.people.addFamily({ unitId: a101, name: 'Dev Krishnan' })
    const [hers] = await kavya.people.myHome()
    const [mine] = await meera.api.people.myHome()
    expect(hers).toMatchObject({ livesHere: true, people: [{ name: 'Kavya Rao' }, { name: 'Rohan Rao' }] })
    expect(hers!.others).toEqual([{ id: expect.any(String), name: 'Meera Krishnan', relation: 'owner' }, { id: expect.any(String), name: 'Dev Krishnan', relation: 'family' }])
    expect(mine).toMatchObject({ livesHere: false, since: null, vehicles: [], people: [{ name: 'Meera Krishnan' }, { name: 'Dev Krishnan', livesHere: false }] })
    expect(mine!.others.map((p) => p.name)).toEqual(['Kavya Rao', 'Rohan Rao'])
    expect(await message(meera.api.people.removeFamily({ residentId: hers!.people[1]!.id }))).toBe('We could not find that person.')
    expect(await message(meera.api.people.saveMyVehicle({ unitId: a101, kind: 'cycle' }))).toBe('We could not find that flat.')
    // The same name in the other household is somebody else.
    expect(await kavya.people.addFamily({ unitId: a101, name: 'Dev Krishnan', phone: newPhone() })).toMatchObject({ already: false })
    expect((await kavya.people.myHome())[0]!.people).toHaveLength(3)
    expect((await meera.api.people.myHome())[0]!.people[1]).toMatchObject({ name: 'Dev Krishnan', phone: null })
  })

  it('has the office send a joining link to whoever cannot come in by themselves', async () => {
    const wanted = async (p = desk) => (await p.api.me.notifications({})).items.filter((n) => n.kind === 'link_wanted').map((n) => [n.title, n.body, n.link])
    const row = async (name: string) => (await meera.api.people.myHome())[0]!.people.find((p) => p.name === name)!
    // Nobody texts codes here, so his number alone opens nothing.
    const dev = await meera.api.people.addFamily({ unitId: a101, name: 'Dev Krishnan', phone: newPhone() })
    expect(dev).toMatchObject({ already: false, needsLink: true })
    const words = ['Dev Krishnan needs a joining link', 'Meera Krishnan asks for it, for A-101. Open the flat and send it.', `/people/${a101}`]
    for (const p of [desk, admin]) expect(await wanted(p)).toEqual([words])
    // Nor does anybody need one who has no number of their own, and a child never does.
    expect(await meera.api.people.addFamily({ unitId: a101, name: 'Kamla', senior: true })).toMatchObject({ needsLink: false })
    expect(await meera.api.people.addFamily({ unitId: a101, name: 'Tara', child: true })).toMatchObject({ needsLink: false })
    expect(await message(meera.api.people.askForLink({ residentId: (await row('Kamla')).id }))).toBe('Add a mobile number for Kamla first.')
    // It can get lost, so it can be asked for again. Twice a day, then a call is better.
    await meera.api.people.askForLink({ residentId: dev.id })
    await meera.api.people.askForLink({ residentId: dev.id })
    expect(await message(meera.api.people.askForLink({ residentId: dev.id }))).toBe('The office has been asked twice today. Please call them.')
    expect(await wanted()).toEqual([words, words, words])

    // With the link he comes in, and has a way back of his own once he has thought of a PIN.
    const { token } = await desk.api.people.inviteResident({ residentId: dev.id })
    const his = await w.as((await (await w.as(null)).auth.acceptInvite({ token })).token)
    expect(await message(meera.api.people.askForLink({ residentId: dev.id }))).toBe('Dev Krishnan can sign in with their own number.')
    await his.auth.setPin({ pin: '4826' })
    await his.auth.logout()
    expect(await message(meera.api.people.askForLink({ residentId: dev.id }))).toBe('Dev Krishnan can sign in with their own number.')
    expect(await wanted()).toHaveLength(3)

    // Somebody else's family is none of hers.
    const joseph = await w.person('resident', soc.id, { name: 'Joseph', unitIds: [a102] })
    const other = await joseph.api.people.addFamily({ unitId: a102, name: 'Mathew', phone: newPhone() })
    expect(await message(meera.api.people.askForLink({ residentId: other.id }))).toBe('We could not find that person.')
  })

  it('leaves the office alone where a number is all it takes', async () => {
    w.platform.revealCodes = true
    const dev = await meera.api.people.addFamily({ unitId: a101, name: 'Dev Krishnan', phone: newPhone() })
    expect(dev.needsLink).toBe(false)
    expect(await message(meera.api.people.askForLink({ residentId: dev.id }))).toBe('Dev Krishnan can sign in with their own number.')
    expect((await desk.api.me.notifications({})).items.map((n) => n.kind)).not.toContain('link_wanted')
  })

  it('has a limit, past which the office helps', async () => {
    for (let i = 1; i < 15; i++) await meera.api.people.addFamily({ unitId: a101, name: `Cousin ${i}` })
    expect(await message(meera.api.people.addFamily({ unitId: a101, name: 'One more' }))).toContain('15 people')
    await add({ unitId: a101, name: 'One more', phone: '', relation: 'family' })
  })
})

describe('the neighbours’ list', () => {
  it('has names and flats of those who live here and agreed, and nothing else', async () => {
    await add({ name: 'Kavya Rao' })
    await add({ name: 'Aarav Rao', phone: '', relation: 'family', child: true })
    await add({ name: 'Arun Gupta', relation: 'owner' })
    // Being added by the office is not a yes.
    expect((await meera.api.people.directory({})).items).toEqual([])
    await w.db.update(schema.residents).set({ inDirectory: true }).where(eq(schema.residents.societyId, soc.id))
    const { items, more } = await meera.api.people.directory({})
    expect(items.map(({ id: _id, ...p }) => p)).toEqual([{ name: 'Meera Krishnan', unit: 'A-101', tower: 'A' }, { name: 'Kavya Rao', unit: 'A-102', tower: 'A' }])
    expect(more).toBe(false)
    expect((await meera.api.people.directory({ search: 'a102' })).items.map((p) => p.name)).toEqual(['Kavya Rao'])
    await meera.api.people.setListed({ residentId: await residentId(meera), listed: false })
    expect((await meera.api.people.directory({})).items.map((p) => p.name)).toEqual(['Kavya Rao'])
    expect(await message(meera.api.people.setListed({ residentId: items[1]!.id, listed: false }))).toBe('We could not find that person.')
  })
  it('is closed to a stranger who has only asked to join', async () => {
    const stranger = await w.person('resident', soc.id, { unitIds: [a102], status: 'pending' })
    for (const call of [() => stranger.api.people.directory({}), () => stranger.api.people.myHome(), () => stranger.api.people.addFamily({ unitId: a102, name: 'Friend' })]) expect(await message(call())).toBe('The office has to confirm your flat first.')
  })
})

describe('the committee', () => {
  it('is chosen by the admin, sees the money, and leaves with the flat', async () => {
    const id = await residentId(meera)
    expect(await message(desk.api.people.setCommittee({ residentId: id, on: true }))).toBe('Your role does not allow this.')
    await admin.api.people.setCommittee({ residentId: id, on: true })
    expect((await meera.api.me.get()).active).toMatchObject({ committee: true })
    expect((await flat()).people[0]).toMatchObject({ committee: true })
    await admin.api.people.setCommittee({ residentId: id, on: false })
    expect((await meera.api.me.get()).active).toMatchObject({ committee: false })
    await admin.api.people.setCommittee({ residentId: id, on: true })
    await desk.api.people.moveOut({ unitId: a101, residentIds: [id] })
    await add({ unitId: a102, name: 'Meera Krishnan', phone: meera.phone, relation: 'owner' })
    expect((await flat(a102)).people[0]).toMatchObject({ committee: false })
    const { id: child } = await add({ unitId: a102, name: 'Tara', phone: '', relation: 'family', child: true })
    expect(await message(admin.api.people.setCommittee({ residentId: child, on: true }))).toContain('must be an adult')
  })
})

describe('who may do what', () => {
  it('keeps residents, guards and accounts out of the office’s work', async () => {
    const accounts = await w.person('accountant', soc.id)
    const supervisor = await w.person('supervisor', soc.id)
    const plumber = await w.person('technician', soc.id)
    const id = await residentId(meera)
    for (const p of [guard, accounts, supervisor, meera, plumber])
      for (const answer of await refusals([
        p.api.people.requests(),
        p.api.people.decideRequest({ residentId: id, answer: 'approve' }),
        p.api.people.addResident({ unitId: a101, name: 'X Y', relation: 'family' }),
        p.api.people.updateResident({ residentId: id, name: 'X Y' }),
        p.api.people.moveOut({ unitId: a101, residentIds: [id] }),
        p.api.people.inviteResident({ residentId: id }),
        p.api.people.importResidents({ rows: [{ flat: 'A-101', name: 'X Y', phone: '', relation: 'owner' }] }),
        p.api.people.saveVehicle({ unitId: a101, kind: 'cycle' }),
        p.api.people.saveFlat({ unitId: a101, layout: '2 BHK', areaSqft: 1000, callFirst: false }),
        p.api.people.setCommittee({ residentId: id, on: true }),
      ]))
        expect(answer).toBe('Your role does not allow this.')
    for (const answer of await refusals([meera.api.people.flats(), meera.api.people.flat({ unitId: a101 }), plumber.api.people.search({ query: 'meera' })])) expect(answer).toBe('Your role does not allow this.')
    for (const p of [accounts, supervisor]) expect((await p.api.people.search({ query: 'meera' })).people[0]!.phone).toContain('xxxxxx')
    expect(await message(desk.api.people.addFamily({ unitId: a101, name: 'X Y' }))).toBe('Your role does not allow this.')
    expect(await message((await w.as(null)).people.directory({}))).toBe('Please sign in again.')
    expect(await flat()).toMatchObject({ people: [{ name: 'Meera Krishnan', committee: false }] })
  })

  it('keeps one flat out of another', async () => {
    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [a102] })
    const id = await residentId(meera)
    expect(await message(arun.api.people.addFamily({ unitId: a101, name: 'Arun' }))).toBe('We could not find that flat.')
    expect(await message(arun.api.people.removeFamily({ residentId: id }))).toBe('We could not find that person.')
    expect(await message(arun.api.people.setListed({ residentId: id, listed: false }))).toBe('We could not find that person.')
    expect((await arun.api.people.myHome()).map((h) => h.label)).toEqual(['A-102'])
  })

  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const outsider = await w.person('admin', other.id)
    const id = await residentId(meera)
    const waiting = await residentId(await w.person('resident', soc.id, { unitIds: [a102], status: 'pending' }), a102)
    const car = await desk.api.people.saveVehicle({ unitId: a101, kind: 'car', number: 'HR26CK4821' })
    const { people } = outsider.api
    for (const answer of await refusals([people.flat({ unitId: a101 }), people.addResident({ unitId: a101, name: 'X Y', relation: 'family' }), people.moveOut({ unitId: a101, residentIds: [id] }), people.saveVehicle({ unitId: a101, kind: 'cycle' }), people.saveFlat({ unitId: a101, layout: '2 BHK', areaSqft: 1000, callFirst: false })]))
      expect(answer).toBe('We could not find that flat.')
    for (const answer of await refusals([people.updateResident({ residentId: id, name: 'X Y' }), people.inviteResident({ residentId: id }), people.setCommittee({ residentId: id, on: true })])) expect(answer).toBe('We could not find that person.')
    expect(await message(people.decideRequest({ residentId: waiting, answer: 'approve' }))).toContain('We could not find that request')
    expect(await message(people.removeVehicle({ vehicleId: car.id }))).toBe('We could not find that vehicle.')
    expect((await people.requests()).items).toHaveLength(0)
    expect(await people.search({ query: 'meera' })).toMatchObject({ people: [] })
    expect(await people.search({ query: '4821' })).toMatchObject({ vehicles: [] })
    expect((await people.directory({})).items).toHaveLength(0)
    expect((await people.flats()).every((u) => u.people === 0)).toBe(true)
    // The same labels exist there. A sheet goes to the sender's own society, and the same car may be known in both.
    const { added } = await people.importResidents({ rows: [{ flat: 'A-101', name: 'Ravi', phone: newPhone(), relation: 'owner' }] })
    expect(added[0]!.unitId).toBe(other.units[0]!.id)
    await people.saveVehicle({ unitId: other.units[0]!.id, kind: 'car', number: 'HR26CK4821' })
    expect((await flat()).people).toHaveLength(1)
  })

  it('lets head office work in one society at a time', async () => {
    const hq = await w.person('hq', null)
    expect(await message(hq.api.people.flats())).toBe('Choose a society first.')
    const inside = await w.as(hq.token, soc.id)
    expect((await inside.people.flat({ unitId: a101 })).people[0]!.phone).toBe(meera.phone)
    await inside.people.addResident({ unitId: a102, name: 'Kavya Rao', phone: newPhone(), relation: 'tenant' })
    expect((await flat(a102)).occupancy).toBe('tenant')
  })
})
