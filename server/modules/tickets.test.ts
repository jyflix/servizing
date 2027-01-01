import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { defaultSettings } from '@shared/settings'
import { deadlines } from '@shared/sla'
import { atTime, DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message } from '../test/harness'
import { raiseSystemTicket } from './tickets'
import { act, audits, give, inbox, kinds, landlord, meanwhile, meera, onDuty, photo, priya, raise, raiseCommon, raju, ramesh, setUp, soc, start, TOO_LATE, w } from './tickets.testkit'

beforeEach(setUp)

describe('raising', () => {
  it('takes priority, title, deadline and contact from what it knows, and tells the office', async () => {
    const t = await raise({ detail: 'Kitchen sink' })
    expect(t).toMatchObject({ number: 1, title: 'Leaking tap or pipe', status: 'new', priority: 'normal', unit: 'A-101', source: 'app', assignee: null, owner: null, asset: null, followers: 0, photoId: null, contact: { name: 'Meera Rao', phone: meera.phone }, raisedBy: 'Meera Rao' })
    expect({ respondBy: t.respondBy, resolveBy: t.resolveBy }).toEqual(deadlines(w.clock, 'plumbing', 'normal', defaultSettings()))
    expect((await raise()).number).toBe(2)
    for (const who of [ramesh, priya]) expect((await inbox(who))[0]).toMatchObject({ kind: 'ticket_new', title: 'New complaint #1', body: 'Leaking tap or pipe, A-101', link: `/complaints/${t.id}` })
    expect(await kinds(meera)).toEqual([])
  })

  it('lets people say it is worse than usual, never better', async () => {
    expect((await raise({ priority: 'high' })).priority).toBe('high')
    expect((await raise({ sub: 'burst', priority: 'low' })).priority).toBe('emergency')
  })

  it('keeps residents to their own flat and shared areas, and everyone to the right kind of place', async () => {
    expect(await message(raise({ unitId: soc.units[1]!.id }))).toBe('We could not find that flat.')
    expect(await message(raise({ category: 'lift', sub: 'noise' }))).toContain('is about shared areas')
    expect(await message(raise({ unitId: undefined }))).toContain('Say where it is')
    expect(await message(raise({ sub: 'sparking' }))).toBe('Choose what the problem is.')
    const guard = await w.person('guard', soc.id)
    expect(await message(raise({}, guard))).toContain('For a flat, ask the helpdesk')
    expect(await raiseCommon({}, guard)).toMatchObject({ source: 'guard', unit: null, place: 'Tower A lobby' })
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    expect(await message(raiseCommon({}, newcomer))).toBe('The office has to confirm your flat first.')
    const accounts = await w.person('accountant', soc.id)
    expect(await message(raiseCommon({}, accounts))).toBe('Your role does not allow this.')
  })

  it('keeps a home that is written as the place from the neighbours, and says what this person can do instead', async () => {
    const [guard, helpdesk, neighbour] = [await w.person('guard', soc.id), priya, await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })]
    const leak = { category: 'plumbing', sub: 'leak' } as const
    for (const place of ['A-101', 'a101', 'Flat no. 101, Tower A', 'A-101 bathroom', 'Mrs Rao, A 101', 'फ्लैट ए १०१', '101']) {
      for (const who of [helpdesk, meera]) expect(await message(raiseCommon({ ...leak, place }, who)), place).toBe('That is a flat. Choose it as the flat, so that only the people there and the staff can read this.')
      for (const who of [guard, raju]) expect(await message(raiseCommon({ ...leak, place }, who)), place).toBe('That is a flat. For a flat, ask the helpdesk.')
      expect(await message(raiseCommon({ ...leak, place }, neighbour)), place).toContain("That is somebody else's flat, and every resident can read this.")
      // Nobody can choose a flat for the lift, the stairs or the water of the whole tower.
      for (const who of [helpdesk, meera, guard, neighbour]) expect(await message(raiseCommon({ place }, who)), place).toBe('Every resident can read this, so write the place and not the flat, such as "Tower B, floor 9".')
    }
    for (const place of ['Gate 2', 'Lift 1, Tower A', 'Basement 1', 'Outside A-101', 'A-101 के बाहर', 'Tower A, floor 1']) expect(await raiseCommon({ place }, guard)).toMatchObject({ place, unit: null })
  })

  it('never sends an emergency back because of how the place is written', async () => {
    await onDuty(raju)
    const guard = await w.person('guard', soc.id)
    const burst = (place: string, who = guard, over = {}) => raiseCommon({ category: 'plumbing', sub: 'burst', place, ...over }, who)
    // Whoever cannot choose a flat has still named one: it is theirs, so they are told, and the crew has their number.
    expect(await burst('a 101')).toMatchObject({ unit: 'A-101', place: '', priority: 'emergency', assignee: { name: 'Raju Kumar' }, source: 'guard', contact: { name: 'Meera Rao', phone: `98xxxxxx${meera.phone.slice(8)}` } })
    expect(await kinds(meera)).toEqual(['ticket_owner'])
    expect((await burst('A-101, bathroom', raju)).contact).toEqual({ name: 'Meera Rao', phone: meera.phone })
    expect(await burst('A-101, bathroom', priya)).toMatchObject({ unit: 'A-101', place: 'A-101, bathroom' })
    expect(await burst('A-101', meera)).toMatchObject({ unit: 'A-101', raisedByMe: true })
    // Also when it is the person who says that it cannot wait.
    expect(await raiseCommon({ category: 'plumbing', sub: 'leak', priority: 'emergency', place: 'A-101' }, priya)).toMatchObject({ unit: 'A-101', priority: 'emergency' })
    // Where it can be two flats, or the lift, it goes out as it was written.
    for (const t of [await burst('A-101 and A-102'), await burst('Outside A-101'), await burst('101 के सामने'), await raiseCommon({ sub: 'trapped', place: 'A-101' }, guard)]) expect(t).toMatchObject({ unit: null, priority: 'emergency' })
    expect(await guard.api.tickets.raise({ category: 'plumbing', sub: 'burst', unitId: soc.units[0]!.id })).toMatchObject({ unit: 'A-101' })
  })

  it('takes an emergency next door from a neighbour, tells the family there, and shows neither of them the other', async () => {
    const neighbour = await w.person('resident', soc.id, { name: 'Kavita Jain', unitIds: [soc.units[1]!.id] })
    const owner = await landlord()
    const t = await raiseCommon({ category: 'plumbing', sub: 'burst', place: 'A-101' }, neighbour)
    expect(t).toMatchObject({ unit: null, place: 'A-101', contact: { name: 'Kavita Jain', phone: neighbour.phone }, closeCode: null })
    expect(await inbox(meera)).toMatchObject([{ kind: 'ticket_new', body: 'Pipe burst or flooding, A-101', link: `/complaints/${t.id}` }])
    // Somebody lives there, so the owner who does not is left in peace. With nobody in, the owner is who can open the door.
    expect(await kinds(owner)).toEqual([])
    await w.db.update(schema.residents).set({ status: 'moved_out' }).where(eq(schema.residents.userId, meera.userId))
    await raiseCommon({ category: 'plumbing', sub: 'burst', place: 'flat A-101' }, neighbour)
    expect(await kinds(owner)).toEqual(['ticket_new'])
    expect(await owner.api.tickets.get({ ticketId: t.id })).toMatchObject({ place: 'A-101', raisedBy: null, contact: null })
  })

  it('lets the helpdesk type in a phone call for any flat, and tells that flat', async () => {
    const t = await raise({ source: 'phone' }, priya)
    expect(t).toMatchObject({ source: 'phone', contact: { name: 'Meera Rao', phone: meera.phone }, closeCode: null })
    expect(await inbox(meera)).toMatchObject([{ kind: 'ticket_new', body: 'Leaking tap or pipe, A-101' }])
    expect((await meera.api.tickets.mine({})).items).toHaveLength(1)
    // From here on it is Meera's complaint, not Priya's.
    await give(t.id)
    expect((await kinds(meera)).at(-1)).toBe('ticket_owner')
    expect(await kinds(priya)).toEqual([])
  })

  it('always leaves the crew a number to ring: of whoever the desk has chosen, or else of the household', async () => {
    const add = (name: string, phone: string | null) => w.db.insert(schema.residents).values({ id: newId('res'), societyId: soc.id, unitId: soc.units[0]!.id, name, phone, relation: 'family', createdAt: w.clock })
    await add('Dilip Rao', null)
    await add('Asha Rao', '9811100044')
    const contact = async (name: string) => (await raise({ source: 'phone', contact: { name } }, priya)).contact
    expect([await contact('Asha Rao'), await contact('Dilip Rao'), await contact('The plumber of the builder')]).toEqual([{ name: 'Asha Rao', phone: '9811100044' }, { name: 'Dilip Rao', phone: meera.phone }, { name: 'The plumber of the builder', phone: meera.phone }])
    // The phone that stands in the flat is nearer to somebody without one than the mobile of whoever is at work.
    await w.db.update(schema.units).set({ homePhone: '01412345678' }).where(eq(schema.units.id, soc.units[0]!.id))
    expect([(await contact('Dilip Rao'))!.phone, (await contact('Asha Rao'))!.phone, (await contact('The plumber of the builder'))!.phone]).toEqual(['01412345678', '9811100044', meera.phone])
  })

  it('lets every app work out the promise before anything is sent, also where a society has its own', async () => {
    const own = await w.society('AMA', (s) => (s.helpdesk.sla = { plumbing: { respond: 30, resolve: 180 } }))
    const flat = own.units[0]!.id
    for (const who of [await w.person('resident', own.id, { unitIds: [flat] }), await w.person('helpdesk', own.id)]) {
      const { society } = await who.api.me.get()
      expect(deadlines(w.clock, 'plumbing', 'normal', society!).resolveBy).toEqual(new Date(w.clock.getTime() + 3 * HOUR))
      expect(await who.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: flat })).toMatchObject(deadlines(w.clock, 'plumbing', 'normal', society!))
    }
  })
  it('moves the promise to the end of the visit the resident asked for', async () => {
    const from = atTime('2027-01-09', '10:00')
    const to = atTime('2027-01-09', '12:00')
    expect(await raise({ slot: { from, to } })).toMatchObject({ slotFrom: from, slotTo: to, dueAt: to })
    expect(await message(raise({ slot: { from: to, to: from } }))).toContain('must be after its start')
    expect(await message(raise({ slot: { from: new Date(w.clock.getTime() - 2 * HOUR), to: new Date(w.clock.getTime() - HOUR) } }))).toContain('already passed')
    expect((await raise({ sub: 'burst', slot: { from, to } })).slotFrom).toBeNull()
  })

  it('attaches only photos the person has just taken for a complaint', async () => {
    const mine = await photo(meera)
    expect(await raise({ photoIds: [mine] })).toMatchObject({ photoId: mine, photos: [{ id: mine, stage: 'issue' }] })
    expect(await message(raise({ photoIds: [await photo(raju)] }))).toContain('did not upload properly')
    expect(await message(raise({ photoIds: [await photo(meera, 'visitor')] }))).toContain('did not upload properly')
  })

  it('numbers complaints without gaps or repeats when many arrive together', async () => {
    const all = await Promise.all(Array.from({ length: 6 }, () => raise()))
    expect(all.map((t) => t.number).sort()).toEqual([1, 2, 3, 4, 5, 6])
    const elsewhere = await w.society('NEE')
    const dev = await w.person('resident', elsewhere.id, { unitIds: [elsewhere.units[0]!.id] })
    expect((await dev.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: elsewhere.units[0]!.id })).number).toBe(1)
  })
})

describe('complaints that cannot wait', () => {
  it('go at once to someone who is here, can do it and has the fewest jobs', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay', skills: ['multi_skill'] })
    const anil = await w.person('technician', soc.id, { name: 'Anil', skills: ['electrician'] })
    const away = await w.person('technician', soc.id, { name: 'Babu', skills: ['plumber'] })
    const admin = await w.person('admin', soc.id)
    for (const who of [raju, vijay, anil]) await onDuty(who)
    await onDuty(away, { outAt: w.clock })
    await give((await raise()).id)
    const t = await raise({ sub: 'burst' })
    expect(t).toMatchObject({ status: 'assigned', assignee: { name: 'Vijay' }, owner: { name: 'Vijay', phone: vijay.phone } })
    expect(t.events.map((e) => [e.kind, e.role])).toEqual([['created', 'resident'], ['assigned', 'system']])
    expect(t.events[1]!.data).toMatchObject({ auto: true, to: 'Vijay', reason: 'Multi-skilled technician, here now, no open jobs' })
    expect(await kinds(vijay)).toEqual(['ticket_assigned'])
    expect((await kinds(raju)).at(-1)).toBe('ticket_new')
    expect(await kinds(admin)).toEqual(['ticket_new'])
    expect(await kinds(anil)).toEqual([])
    expect(await kinds(away)).toEqual([])
    expect((await inbox(meera)).at(-1)).toMatchObject({ kind: 'ticket_owner', title: 'Vijay will handle it' })
  })

  it('stay new when nobody is here, and say so to the supervisors', async () => {
    await onDuty(raju, { status: 'leave', inAt: null })
    // Muting complaints quietens the chatter, not the ones nobody is handling.
    for (const who of [ramesh, priya]) await who.api.me.update({ muted: ['tickets'] })
    const t = await raise({ sub: 'no_water', place: 'Kitchen' })
    expect(t).toMatchObject({ status: 'new', assignee: null, priority: 'high' })
    for (const who of [ramesh, priya]) expect(await inbox(who)).toMatchObject([{ kind: 'ticket_nobody', title: 'Nobody is free for #1', body: 'No water, A-101, Kitchen. Please assign someone now.' }])
    await raise()
    expect(await kinds(ramesh)).toHaveLength(1)
  })

  it('go to two different people when they arrive together', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay', skills: ['plumber'] })
    await onDuty(raju)
    await onDuty(vijay)
    const both = await Promise.all([raise({ sub: 'burst' }), raise({ sub: 'burst' })])
    expect(both.map((t) => t.assignee?.name).sort()).toEqual(['Raju Kumar', 'Vijay'])
  })

  it('find the night shift after midnight, but not someone who forgot to punch out', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay', skills: ['plumber'] })
    w.clock = atTime('2026-12-31', '02:00')
    await w.db.update(schema.memberships).set({ shift: 'C' }).where(eq(schema.memberships.id, raju.membershipId))
    await onDuty(raju, { day: '2026-12-30', inAt: atTime('2026-12-30', '22:00') })
    await onDuty(vijay, { day: '2026-12-30', inAt: atTime('2026-12-30', '09:00') })
    expect((await raise({ sub: 'burst' })).assignee?.name).toBe('Raju Kumar')
    const crew = await ramesh.api.tickets.candidates({ ticketId: (await raise()).id })
    expect(crew.map((c) => [c.name, c.here])).toEqual([['Raju Kumar', true], ['Vijay', false], ['Ramesh Yadav', false]])
  })

  it('find someone the supervisor marked present by hand, until their shift is over', async () => {
    await onDuty(raju, { inAt: null })
    expect((await raise({ sub: 'burst' })).assignee?.name).toBe('Raju Kumar')
    w.clock = atTime('2026-12-30', '18:30')
    expect((await raise({ sub: 'burst' })).assignee).toBeNull()
  })

  it('see one person with two roles once, with all their skills', async () => {
    await w.db.insert(schema.memberships).values({ id: newId('mem'), userId: raju.userId, orgId: w.orgId, societyId: soc.id, role: 'supervisor', skills: ['electrician'] })
    await onDuty(raju)
    expect((await raise({ category: 'electrical', sub: 'sparking' })).assignee?.name).toBe('Raju Kumar')
    const crew = await ramesh.api.tickets.candidates({ ticketId: (await raise()).id })
    expect(crew.map((c) => [c.name, c.match])).toEqual([['Raju Kumar', 'exact'], ['Ramesh Yadav', 'none']])
  })

  it('are raised the same way by the system, linked to their asset', async () => {
    const [society] = await w.db.select().from(schema.societies).where(eq(schema.societies.id, soc.id))
    const assetId = newId('ast')
    await w.db.insert(schema.assets).values({ id: assetId, societyId: soc.id, name: 'Lift 1', kind: 'lift', code: 'L1' })
    const lift = await w.person('technician', soc.id, { name: 'Imran', skills: ['lift'] })
    await onDuty(lift)
    const made = await raiseSystemTicket(w.services, { society: society!, actorId: raju.userId, category: 'lift', sub: 'stopped', title: 'Lift 1: oil pressure low', detail: '2 bar, should be 4 to 6', place: 'Tower A', assetId, priority: 'high' })
    const t = await ramesh.api.tickets.get({ ticketId: made.id })
    expect(t).toMatchObject({ number: made.number, source: 'upkeep', status: 'assigned', assignee: { name: 'Imran' }, asset: { id: assetId, name: 'Lift 1' }, unit: null, contact: null })
    expect((await lift.api.tickets.jobs()).open).toMatchObject([{ id: made.id, contact: null, place: 'Tower A', detail: '2 bar, should be 4 to 6' }])
    expect(t.events[0]).toMatchObject({ kind: 'created', role: 'system' })
  })
})

describe('who gets the job', () => {
  it('ranks the crew with a plain reason', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay', skills: ['multi_skill'] })
    const anil = await w.person('technician', soc.id, { name: 'Anil', skills: ['electrician'] })
    await onDuty(vijay)
    await onDuty(anil)
    await onDuty(raju, { status: 'leave', inAt: null })
    await give((await raise()).id, vijay)
    const t = await raise()
    const list = await ramesh.api.tickets.candidates({ ticketId: t.id })
    expect(list.map((c) => c.reason)).toEqual([
      'Multi-skilled technician, here now, 1 open job',
      'Plumber, on leave today, no open jobs',
      'Electrician by trade, here now, no open jobs',
      'No trade recorded, not in yet, no open jobs',
    ])
    expect(list.map((c) => c.fits)).toEqual([true, false, false, false])
    expect(await message(raju.api.tickets.candidates({ ticketId: t.id }))).toBe('Your role does not allow this.')
  })

  it('names one owner, tells everyone it concerns, and frees whoever had it before', async () => {
    const t = await raise()
    const given = await give(t.id)
    expect(given).toMatchObject({ status: 'assigned', assignee: { id: raju.userId, name: 'Raju Kumar', phone: raju.phone }, owner: { name: 'Raju', phone: raju.phone } })
    expect((await inbox(raju))[0]).toMatchObject({ kind: 'ticket_assigned', title: 'New job: Leaking tap or pipe', body: '#1 at A-101' })
    expect((await inbox(meera))[0]).toMatchObject({ kind: 'ticket_owner', title: 'Raju Kumar will handle it' })
    expect(await message(give(t.id))).toBe('Raju Kumar already has this job.')
    const vijay = await w.person('technician', soc.id, { name: 'Vijay' })
    await act(raju, t.id, 'travel')
    await give(t.id, vijay)
    expect((await inbox(raju)).at(-1)).toMatchObject({ kind: 'ticket_released', title: 'You need not go: Leaking tap or pipe', body: '#1 is now with Vijay.' })
    expect(await message(act(raju, t.id, 'start'))).toBe('Only the person who has this job can do that.')
    await act(vijay, t.id, 'start')
    expect(await message(give(t.id))).toContain('Work has already started')
  })

  it('calls people by the name they go by', async () => {
    const names = { 'Md. Imran Khan': 'Md. Imran', 'Dr Rao': 'Dr Rao', Sunita: 'Sunita', 'Raju Kumar': 'Raju' }
    const t = await raise()
    for (const [name, short] of Object.entries(names)) expect((await give(t.id, await w.person('technician', soc.id, { name }))).owner?.name).toBe(short)
  })

  it('only gives jobs to working crew of this society', async () => {
    const t = await raise()
    const elsewhere = await w.society('NEE')
    const stranger = await w.person('technician', elsewhere.id)
    for (const who of [stranger, priya, meera]) expect(await message(give(t.id, who))).toBe('We could not find that crew member.')
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, raju.membershipId))
    expect(await message(give(t.id))).toBe('We could not find that crew member.')
  })

  it('settles two supervisors assigning at the same moment', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay' })
    const t = await raise()
    meanwhile(() => priya.api.tickets.assign({ ticketId: t.id, userId: vijay.userId }))
    expect(await message(give(t.id, raju))).toBe(TOO_LATE)
    expect((await ramesh.api.tickets.get({ ticketId: t.id })).assignee?.name).toBe('Vijay')
    expect(await kinds(raju)).toEqual([])
    // The job was taken away while Vijay was tapping: his tap must not land on somebody else's job.
    meanwhile(() => give(t.id, raju))
    expect(await message(act(vijay, t.id, 'accept'))).toBe(TOO_LATE)
  })
})

describe('doing the work', () => {
  it('goes from raised to confirmed, telling the resident what matters', async () => {
    const t = await raise()
    await give(t.id)
    expect((await act(raju, t.id, 'accept')).respondedAt).toEqual(w.clock)
    await act(raju, t.id, 'travel')
    w.later(10 * MINUTE)
    expect(await act(raju, t.id, 'start')).toMatchObject({ status: 'in_progress', visits: 1, startedAt: w.clock, can: ['hold', 'resolve'] })
    w.later(20 * MINUTE)
    const done = await act(raju, t.id, 'resolve', { note: 'Changed the washer', photoIds: [await photo(raju)] })
    expect(done).toMatchObject({ status: 'resolved', resolvedAt: w.clock, fixNote: 'Changed the washer', photos: [{ stage: 'after' }], can: [], closesItselfAt: new Date(w.clock.getTime() + 48 * HOUR) })
    expect((await meera.api.tickets.get({ ticketId: t.id })).can.sort()).toEqual(['close', 'reopen'])
    expect(await act(meera, t.id, 'close')).toMatchObject({ status: 'closed', closedAt: w.clock, closedWithCode: false })
    expect(await kinds(meera)).toEqual(['ticket_owner', 'ticket_on_the_way', 'ticket_resolved'])
    expect(done.events.map((e) => e.kind)).toEqual(['created', 'assigned', 'accepted', 'on_the_way', 'started', 'resolved'])
  })

  it('counts a double tap once, and does not cancel work that has just begun', async () => {
    const t = await raise()
    await give(t.id)
    meanwhile(() => act(raju, t.id, 'start'))
    expect(await message(act(raju, t.id, 'start'))).toBe(TOO_LATE)
    expect((await raju.api.tickets.get({ ticketId: t.id })).visits).toBe(1)
    const other = await raise()
    await give(other.id)
    meanwhile(() => act(raju, other.id, 'start'))
    expect(await message(act(meera, other.id, 'cancel'))).toBe(TOO_LATE)
    expect((await meera.api.tickets.get({ ticketId: other.id })).status).toBe('in_progress')
  })

  it('refuses steps out of order and says where things stand', async () => {
    const t = await raise()
    await give(t.id)
    expect(await message(act(raju, t.id, 'resolve', { note: 'Done', photoIds: [await photo(raju)] }))).toBe('This complaint is "Assigned" now, so that cannot be done.')
    expect(await message(act(meera, t.id, 'accept'))).toBe('Only the person who has this job can do that.')
    await act(raju, t.id, 'start')
    expect(await message(act(meera, t.id, 'cancel'))).toBe('This complaint is "In progress" now, so that cannot be done.')
  })

  it('needs a note and a photo of the finished work', async () => {
    const t = await raise()
    await start(t.id)
    expect(await message(act(raju, t.id, 'resolve', { photoIds: [await photo(raju)] }))).toContain('Write what you did')
    expect(await message(act(raju, t.id, 'resolve', { note: 'Done' }))).toBe('Add a photo of the finished work.')
    await raju.api.tickets.addPhoto({ ticketId: t.id, photoIds: [await photo(raju)], stage: 'before' })
    expect(await message(act(raju, t.id, 'resolve', { note: 'Done' }))).toBe('Add a photo of the finished work.')
    await raju.api.tickets.addPhoto({ ticketId: t.id, photoIds: [await photo(raju)], stage: 'after' })
    expect((await act(raju, t.id, 'resolve', { note: 'Done' })).status).toBe('resolved')
  })

  it('stops the clock on hold and gives the time back', async () => {
    const t = await raise()
    await start(t.id)
    expect(await message(act(raju, t.id, 'hold'))).toBe('Say what the job is waiting for.')
    expect(await message(act(raju, t.id, 'hold', { holdReason: 'part', until: w.clock }))).toContain('still to come')
    const until = atTime('2026-12-31', '11:00')
    expect(await act(raju, t.id, 'hold', { holdReason: 'part', until })).toMatchObject({ status: 'on_hold', holdReason: 'part', holdUntil: until, heldAt: w.clock })
    expect((await inbox(meera)).at(-1)).toMatchObject({ kind: 'ticket_held', body: 'Leaking tap or pipe. Waiting for a part until tomorrow, 11:00 am.' })
    w.later(5 * HOUR)
    const back = await act(ramesh, t.id, 'resume')
    expect(back).toMatchObject({ status: 'in_progress', heldAt: null, heldMs: 5 * HOUR, holdReason: '', holdUntil: null, visits: 1, dueAt: new Date(t.dueAt.getTime() + 5 * HOUR) })
    expect((await inbox(raju)).at(-1)).toMatchObject({ kind: 'ticket_resumed' })
  })

  it('gives back working time, not a free night', async () => {
    // Due on 1 January at 10:30 am. Put on hold at 7 pm and taken up again at 9 the next morning: two working hours lost.
    const t = await raise()
    await start(t.id)
    w.clock = atTime('2026-12-30', '19:00')
    await act(raju, t.id, 'hold', { holdReason: 'resident' })
    w.clock = atTime('2026-12-31', '09:00')
    expect(await act(raju, t.id, 'resume')).toMatchObject({ heldMs: 2 * HOUR, dueAt: atTime('2027-01-01', '12:30') })
  })

  it('does not count a wait twice when two people take the job off hold', async () => {
    const t = await raise()
    await start(t.id)
    await act(raju, t.id, 'hold', { holdReason: 'part' })
    w.later(HOUR)
    // Raju takes it up and has to stop again while Ramesh is still looking at the first hold.
    meanwhile(async () => {
      await act(raju, t.id, 'resume')
      w.later(HOUR)
      await act(raju, t.id, 'hold', { holdReason: 'vendor' })
    })
    expect(await message(act(ramesh, t.id, 'resume'))).toBe(TOO_LATE)
    expect(await ramesh.api.tickets.get({ ticketId: t.id })).toMatchObject({ status: 'on_hold', heldMs: HOUR, holdReason: 'vendor' })
  })

  it('counts a wait of many weeks in full', async () => {
    const t = await raise()
    await start(t.id)
    await act(raju, t.id, 'hold', { holdReason: 'vendor' })
    w.later(40 * DAY)
    expect((await act(raju, t.id, 'resume')).dueAt).toEqual(new Date(t.dueAt.getTime() + 40 * DAY))
  })

  it('counts the first visit even when the job was on hold before anyone started', async () => {
    const t = await raise()
    await give(t.id)
    await act(raju, t.id, 'hold', { holdReason: 'resident' })
    expect(await act(raju, t.id, 'resume')).toMatchObject({ status: 'in_progress', visits: 1, startedAt: w.clock })
  })

  it('takes a job off hold when it is given to someone else', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay' })
    const t = await raise()
    await start(t.id)
    await act(raju, t.id, 'hold', { holdReason: 'part' })
    w.later(2 * HOUR)
    expect(await give(t.id, vijay)).toMatchObject({ status: 'assigned', heldAt: null, heldMs: 2 * HOUR, holdReason: '' })
  })

  it('never puts an emergency on hold', async () => {
    const t = await raise({ sub: 'burst' })
    expect((await start(t.id)).can).toEqual(['resolve'])
    for (const who of [raju, ramesh]) expect(await message(act(who, t.id, 'hold', { holdReason: 'part' }))).toContain('An emergency cannot be put on hold')
    const other = await raise()
    await start(other.id)
    await act(raju, other.id, 'hold', { holdReason: 'part' })
    expect(await message(ramesh.api.tickets.setPriority({ ticketId: other.id, priority: 'emergency' }))).toContain('off hold first')
  })

  it('goes back to the supervisor when the crew cannot take it', async () => {
    const t = await raise()
    await give(t.id)
    await act(raju, t.id, 'accept')
    expect(await act(raju, t.id, 'decline', { note: 'On another floor' })).toMatchObject({ status: 'new', assignee: null, respondedAt: null })
    expect((await inbox(ramesh)).at(-1)).toMatchObject({ kind: 'ticket_declined', title: 'Raju Kumar cannot take #1', body: 'Leaking tap or pipe. On another floor' })
  })

  it('cancels only before the work begins, and the office must say why', async () => {
    const mine = await raise()
    await give(mine.id)
    expect((await act(meera, mine.id, 'cancel')).status).toBe('cancelled')
    expect((await inbox(raju)).at(-1)).toMatchObject({ kind: 'ticket_released', body: '#1 was cancelled.' })
    const theirs = await raise()
    expect(await message(act(priya, theirs.id, 'cancel'))).toContain('Say why it is being cancelled')
    await act(priya, theirs.id, 'cancel', { note: 'Same as #1' })
    expect((await inbox(meera)).at(-1)).toMatchObject({ kind: 'ticket_cancelled', body: 'Same as #1' })
    expect(await audits('ticket.cancel')).toEqual(['Priya Nair cancelled complaint #2 (Leaking tap or pipe, A-101): Same as #1'])
  })
})
