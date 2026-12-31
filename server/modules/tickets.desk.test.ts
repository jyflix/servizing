import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { OPEN_STATUSES } from '@shared/tickets'
import { atTime, DAY, HOUR, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message } from '../test/harness'
import { ticketJobs } from './tickets'
import { act, finish, give, inbox, kinds, landlord, meanwhile, meera, photo, priya, raise, raiseCommon, raju, ramesh, refusesAll, setUp, soc, start, w } from './tickets.testkit'

beforeEach(setUp)

const { tickets } = schema

describe('the conversation', () => {
  it('reaches the other side, and keeps staff notes among staff', async () => {
    const t = await raise()
    await meera.api.tickets.comment({ ticketId: t.id, note: 'Please come after 6' })
    expect((await inbox(priya)).at(-1)).toMatchObject({ kind: 'ticket_comment', title: 'Meera Rao on "Leaking tap or pipe"', body: 'Please come after 6' })
    await give(t.id)
    await meera.api.tickets.comment({ ticketId: t.id, note: 'Bring a long spanner' })
    expect((await inbox(raju)).at(-1)?.body).toBe('Bring a long spanner')
    await raju.api.tickets.comment({ ticketId: t.id, note: 'Reaching at 6:15' })
    expect((await inbox(meera)).at(-1)?.body).toBe('Reaching at 6:15')
    const before = (await inbox(meera)).length
    await ramesh.api.tickets.comment({ ticketId: t.id, note: 'Third time this month, check the riser', internal: true })
    expect((await inbox(raju)).at(-1)?.body).toContain('check the riser')
    expect(await inbox(meera)).toHaveLength(before)
    const committee = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], committee: true })
    for (const who of [meera, committee]) expect(JSON.stringify(await who.api.tickets.get({ ticketId: t.id }))).not.toContain('riser')
    expect((await raju.api.tickets.get({ ticketId: t.id })).events.at(-1)).toMatchObject({ kind: 'comment', internal: true, by: 'Ramesh Yadav', role: 'supervisor' })
    expect(await message(meera.api.tickets.comment({ ticketId: t.id, note: 'x', internal: true }))).toBe('Private notes are for staff only.')
    await act(raju, t.id, 'start')
    await act(raju, t.id, 'resolve', { note: 'Done', photoIds: [await photo(raju)] })
    await act(meera, t.id, 'close')
    expect(await message(meera.api.tickets.comment({ ticketId: t.id, note: 'It is back' }))).toContain('Reopen it if the problem is still there')
  })

  it('lets the resident ask again, but only every four hours', async () => {
    const t = await raise()
    await meera.api.tickets.remind({ ticketId: t.id })
    expect((await inbox(priya)).at(-1)).toMatchObject({ kind: 'ticket_reminder', title: 'Reminder: Leaking tap or pipe', body: 'Meera Rao is still waiting. #1, A-101.' })
    expect(await message(meera.api.tickets.remind({ ticketId: t.id }))).toBe('A reminder went out at 10:30 am. You can send the next one after 2:30 pm.')
    expect(await meera.api.tickets.get({ ticketId: t.id })).toMatchObject({ canRemind: false, remindAgainAt: new Date(w.clock.getTime() + 4 * HOUR) })
    await give(t.id)
    w.later(4 * HOUR)
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    meanwhile(() => dev.api.tickets.remind({ ticketId: t.id }))
    expect(await message(meera.api.tickets.remind({ ticketId: t.id }))).toContain('A reminder went out')
    expect((await kinds(raju)).filter((k) => k === 'ticket_reminder')).toHaveLength(1)
    expect(await message(raju.api.tickets.remind({ ticketId: t.id }))).toContain('Only the person who raised this')
  })

  it('lets neighbours say "me too" and hear when it is fixed', async () => {
    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
    const t = await raiseCommon()
    expect(await arun.api.tickets.follow({ ticketId: t.id })).toEqual({ following: true, followers: 1 })
    expect(await arun.api.tickets.follow({ ticketId: t.id })).toEqual({ following: true, followers: 1 })
    expect((await arun.api.tickets.common({})).items).toMatchObject([{ id: t.id, followers: 1, following: true, raisedByMe: false }])
    expect(await message(meera.api.tickets.follow({ ticketId: t.id }))).toContain('You raised this one')
    expect(await message(arun.api.tickets.comment({ ticketId: t.id, note: 'Also shaking' }))).toContain('You can follow it instead')
    await finish(t.id)
    expect((await inbox(arun)).at(-1)).toMatchObject({ kind: 'ticket_fixed', title: 'Fixed: Jerks or strange noise', body: 'Tower A lobby. You asked to hear about this one.' })
    expect(await arun.api.tickets.unfollow({ ticketId: t.id })).toEqual({ following: false, followers: 0 })
    expect(await message(meera.api.tickets.follow({ ticketId: (await raise()).id }))).toContain('Only problems in shared areas')
  })
})

describe('who sees what', () => {
  it('keeps one flat out of another flat’s complaint', async () => {
    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
    const t = await raise({ photoIds: [await photo(meera)] })
    const gone = 'We could not find that complaint.'
    const { api } = arun
    const ticketId = t.id
    await refusesAll(gone, [
      () => api.tickets.get({ ticketId }),
      () => act(arun, ticketId, 'cancel'),
      () => api.tickets.comment({ ticketId, note: 'x' }),
      () => api.tickets.remind({ ticketId }),
      () => api.tickets.rate({ ticketId, stars: 1 }),
      () => api.tickets.follow({ ticketId }),
      () => api.tickets.unfollow({ ticketId }),
      () => api.tickets.addPhoto({ ticketId, photoIds: ['fil_x'] }),
    ])
    expect((await api.tickets.mine({})).items).toEqual([])
    expect((await api.tickets.common({})).items).toEqual([])
    await refusesAll('Your role does not allow this.', [
      () => api.tickets.board(),
      () => api.tickets.list({}),
      () => api.tickets.jobs(),
      () => api.tickets.myStats(),
      () => api.tickets.candidates({ ticketId }),
      () => api.tickets.assign({ ticketId, userId: raju.userId }),
      () => api.tickets.setPriority({ ticketId, priority: 'high' }),
      () => api.tickets.setDefect({ ticketId, defect: true }),
      () => api.tickets.addPart({ ticketId, itemId: 'itm_x', qty: 1 }),
      () => api.tickets.addLabour({ ticketId }),
      () => api.tickets.removePart({ ticketId, id: 'evt_x' }),
    ])
  })

  it('shows neighbours what is being done in shared areas, not who complained', async () => {
    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
    const t = await raiseCommon({ photoIds: [await photo(meera)] })
    await give(t.id)
    await meera.api.tickets.comment({ ticketId: t.id, note: 'Third floor too' })
    const seen = await arun.api.tickets.get({ ticketId: t.id })
    expect(seen.photos).toHaveLength(1)
    expect(seen).toMatchObject({ owner: { name: 'Raju', phone: raju.phone }, raisedBy: null, contact: null, can: [], canFollow: true, charges: [] })
    expect(JSON.stringify(seen)).not.toContain('Meera')
    expect(JSON.stringify(seen)).not.toContain(meera.phone)
    for (const [category, sub] of [['security', 'guard'], ['security', 'noise'], ['security', 'wrong_parking'], ['other', 'billing'], ['other', 'app']] as const) {
      const personal = await raiseCommon({ category, sub, place: 'Main gate' })
      expect(await message(arun.api.tickets.get({ ticketId: personal.id })), sub).toBe('We could not find that complaint.')
    }
    const guard = await w.person('guard', soc.id)
    expect((await guard.api.tickets.common({})).items.map((x) => x.id)).toEqual([t.id])
    // Guards never see a whole phone number.
    expect((await guard.api.tickets.get({ ticketId: t.id })).owner?.phone).toMatch(/^\d{2}x{6}\d{2}$/)
    expect((await guard.api.tickets.common({})).items[0]!.assignee?.phone).toMatch(/^\d{2}x{6}\d{2}$/)
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], status: 'pending' })
    await refusesAll('The office has to confirm your flat first.', [
      () => newcomer.api.tickets.common({}),
      () => newcomer.api.tickets.get({ ticketId: t.id }),
      () => newcomer.api.tickets.follow({ ticketId: t.id }),
    ])
  })

  it('leaves a complaint to the people living there, and lets the owner who pays for it look on', async () => {
    const owner = await landlord()
    const t = await raise()
    await start(t.id)
    await raju.api.tickets.addLabour({ ticketId: t.id })
    const seen = await owner.api.tickets.get({ ticketId: t.id })
    expect(seen).toMatchObject({ closeCode: null, can: [], canRate: false, canRemind: false, you: { owner: false }, raisedBy: 'Meera Rao', contact: null })
    expect(seen.charges).toHaveLength(1)
    expect((await owner.api.tickets.mine({})).items).toHaveLength(1)
    await refusesAll('Only the resident or the office can do that.', [() => act(owner, t.id, 'cancel'), () => act(owner, t.id, 'close'), () => act(owner, t.id, 'reopen')])
    expect(await kinds(owner)).toEqual([])
    await owner.api.tickets.comment({ ticketId: t.id, note: 'Please fit a brass one' })
    for (const who of [meera, raju]) expect((await inbox(who)).at(-1)?.body).toBe('Please fit a brass one')
    await act(raju, t.id, 'resolve', { note: 'Fitted', photoIds: [await photo(raju)] })
    expect(await message(owner.api.tickets.rate({ ticketId: t.id, stars: 1 }))).toContain('Only the person this work was done for')
  })

  it('gives the complaint to the owner while nobody lives in the flat', async () => {
    const owner = await landlord()
    await w.db.update(schema.residents).set({ status: 'moved_out' }).where(eq(schema.residents.userId, meera.userId))
    const t = await raise({}, priya)
    expect(await inbox(owner)).toMatchObject([{ kind: 'ticket_new', body: 'Leaking tap or pipe, A-101' }])
    await start(t.id)
    expect((await owner.api.tickets.get({ ticketId: t.id })).closeCode).toMatch(/^\d{4}$/)
    await act(raju, t.id, 'resolve', { note: 'Fitted', photoIds: [await photo(raju)] })
    expect((await kinds(owner)).at(-1)).toBe('ticket_resolved')
    expect((await act(owner, t.id, 'close')).status).toBe('closed')
    expect((await owner.api.tickets.rate({ ticketId: t.id, stars: 5 })).rating).toBe(5)
  })

  it('counts the owner in when they raised it themselves, and sends the crew to whoever lives there', async () => {
    const owner = await landlord()
    const t = await raise({}, owner)
    expect(t).toMatchObject({ you: { owner: true }, contact: { name: 'Meera Rao', phone: meera.phone } })
    expect(t.closeCode).toMatch(/^\d{4}$/)
    expect((await meera.api.tickets.get({ ticketId: t.id })).closeCode).toBe(t.closeCode)
    // The crew will be ringing Meera's bell, so she hears about it at once.
    expect(await inbox(meera)).toMatchObject([{ kind: 'ticket_new' }])
    expect(await kinds(owner)).toEqual([])
    await finish(t.id)
    for (const who of [owner, meera]) expect((await kinds(who)).at(-1)).toBe('ticket_resolved')
    w.later(3 * DAY)
    await ticketJobs[1]!.run(w.services)
    for (const who of [owner, meera]) expect((await kinds(who)).at(-1)).toBe('ticket_closed')
  })

  it('keeps a rating between the resident, the person rated and the office', async () => {
    const arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
    const vijay = await w.person('technician', soc.id, { name: 'Vijay' })
    const t = await finish((await raiseCommon()).id)
    await meera.api.tickets.rate({ ticketId: t.id, stars: 2, note: 'Left a mess' })
    for (const who of [meera, raju, ramesh]) expect(await who.api.tickets.get({ ticketId: t.id })).toMatchObject({ rating: 2, ratingNote: 'Left a mess' })
    for (const who of [arun, vijay]) {
      const seen = await who.api.tickets.get({ ticketId: t.id })
      expect(seen).toMatchObject({ rating: null, ratingNote: '' })
      expect(JSON.stringify(seen)).not.toContain('Left a mess')
      expect(seen.events.map((e) => e.kind)).not.toContain('rated')
    }
  })

  it('keeps one society out of another, and lets head office look but not touch', async () => {
    const elsewhere = await w.society('NEE')
    const outsider = await w.person('admin', elsewhere.id)
    const crew = await w.person('technician', elsewhere.id)
    const t = await raise()
    await refusesAll('We could not find that complaint.', [
      () => outsider.api.tickets.get({ ticketId: t.id }),
      () => act(outsider, t.id, 'cancel', { note: 'x' }),
      () => outsider.api.tickets.candidates({ ticketId: t.id }),
      () => outsider.api.tickets.assign({ ticketId: t.id, userId: crew.userId }),
      () => outsider.api.tickets.setPriority({ ticketId: t.id, priority: 'low' }),
      () => outsider.api.tickets.setDefect({ ticketId: t.id, defect: true }),
      () => outsider.api.tickets.comment({ ticketId: t.id, note: 'x', internal: true }),
      () => crew.api.tickets.get({ ticketId: t.id }),
      () => crew.api.tickets.addLabour({ ticketId: t.id }),
    ])
    expect((await outsider.api.tickets.board()).items).toEqual([])
    expect((await outsider.api.tickets.list({})).total).toBe(0)
    const hq = await w.person('hq', null)
    expect(await message(hq.api.tickets.board())).toBe('Choose a society first.')
    const inside = await w.as(hq.token, soc.id)
    expect((await inside.tickets.board()).items).toHaveLength(1)
    expect((await inside.tickets.get({ ticketId: t.id })).can).toEqual([])
    expect(await message(inside.tickets.act({ ticketId: t.id, action: 'cancel', note: 'x' }))).toBe('Only the resident or the office can do that.')
  })
})

describe('lists', () => {
  /** A finished job from the past, written straight to the table. */
  const past = async (number: number, over: Partial<typeof tickets.$inferInsert> = {}) => {
    const at = new Date(w.clock.getTime() - HOUR)
    await w.db.insert(tickets).values({ id: newId('tkt'), societyId: soc.id, number, unitId: soc.units[0]!.id, category: 'plumbing', sub: 'leak', title: `Old job ${number}`, raisedBy: meera.userId, assigneeId: raju.userId, status: 'closed', respondBy: at, resolveBy: w.clock, resolvedAt: at, closedAt: at, visits: 1, closeCode: '1111', createdAt: new Date(at.getTime() - HOUR), ...over })
  }

  it('put what is still going on first for a resident, and page through the rest', async () => {
    await Promise.all(Array.from({ length: 45 }, (_, i) => past(900 + i, { createdAt: new Date(w.clock.getTime() - i * MINUTE) })))
    w.clock = new Date(w.clock.getTime() - DAY)
    const old = await raise()
    w.later(DAY)
    const first = await meera.api.tickets.mine({})
    expect(first.items[0]!.id).toBe(old.id)
    expect([first.items.length, first.more]).toEqual([40, true])
    const second = await meera.api.tickets.mine({ page: 1 })
    expect([second.items.length, second.more]).toEqual([6, false])
    expect(new Set([...first.items, ...second.items].map((t) => t.id)).size).toBe(46)
  })

  it('give the crew the most pressing job first, and what they finished today', async () => {
    const waiting = await raise()
    await start(waiting.id)
    await act(raju, waiting.id, 'hold', { holdReason: 'part' })
    const low = await raise({ sub: 'fitting' })
    const normal = await raise()
    const burst = await raise({ sub: 'burst' })
    for (const t of [low, normal, burst]) await give(t.id)
    const today = await finish((await raise()).id)
    await past(900, { resolvedAt: new Date(w.clock.getTime() - DAY) })
    const { open, done } = await raju.api.tickets.jobs()
    expect(open.map((t) => t.id)).toEqual([burst.id, normal.id, low.id, waiting.id])
    expect(done.map((t) => t.id)).toEqual([today.id])
    expect(open[0]).toMatchObject({ unit: 'A-101', contact: { name: 'Meera Rao', phone: meera.phone } })
    expect(await message(priya.api.tickets.jobs())).toBe('Your role does not allow this.')
  })

  it('show the board everything open, everything waiting to be confirmed and what closed today', async () => {
    const open = await raise()
    const waiting = await finish((await raise()).id)
    await past(900)
    await past(901, { closedAt: new Date(w.clock.getTime() - DAY) })
    await act(meera, (await raise()).id, 'cancel')
    const { items, more } = await ramesh.api.tickets.board()
    expect(items.map((t) => t.number)).toEqual([open.number, waiting.number, 900])
    expect(more).toBe(false)
  })

  it('find complaints by status, person, flat, words, number, day and lateness', async () => {
    const leak = await raise()
    await give(leak.id)
    const lift = await raiseCommon({ detail: 'Between 2 and 3' })
    await raise({ unitId: soc.units[2]!.id, category: 'electrical', sub: 'fan' }, priya)
    const find = async (over: Parameters<typeof ramesh.api.tickets.list>[0]) => (await ramesh.api.tickets.list(over)).items.map((t) => t.number)
    expect(await find({})).toEqual([3, 2, 1])
    expect(await find({ status: ['assigned'] })).toEqual([1])
    expect(await find({ status: [...OPEN_STATUSES] })).toEqual([3, 2, 1])
    expect(await find({ assigneeId: raju.userId })).toEqual([1])
    expect(await find({ assigneeId: null })).toEqual([3, 2])
    expect(await find({ unitId: soc.units[2]!.id })).toEqual([3])
    expect(await find({ category: 'lift' })).toEqual([2])
    expect(await find({ search: 'lobby' })).toEqual([2])
    expect(await find({ search: 'raju' })).toEqual([1])
    expect(await find({ search: '#3' })).toEqual([3])
    expect(await find({ search: '100%' })).toEqual([])
    // However the flat is written. A number with a # in front is that one complaint.
    expect(await find({ search: 'a101' })).toEqual(await find({ search: 'A-101' }))
    expect((await find({ search: 'a101' })).length).toBeGreaterThan(0)
    expect(await find({ search: '#101' })).toEqual([])
    // Sorted before it is cut into pages. What has no value stands last, both ways.
    expect(await find({ sort: 'raised', down: false })).toEqual([1, 2, 3])
    expect(await find({ sort: 'title', down: false })).toEqual(await find({ sort: 'title', down: true }).then((x) => x.toReversed()))
    expect((await find({ sort: 'who', down: false }))[0]).toBe(1)
    expect((await find({ sort: 'who', down: true }))[0]).toBe(1)
    expect((await find({ sort: 'status', down: true }))[0]).toBe(1)
    const due = async (down: boolean) => (await ramesh.api.tickets.list({ sort: 'time', down })).items.map((t) => t.dueAt.getTime())
    expect(await due(false)).toEqual([...(await due(true))].sort((a, b) => a - b))
    expect(await find({ from: '2026-12-31' })).toEqual([])
    expect(await find({ from: '2026-12-30', to: '2026-12-30' })).toEqual([3, 2, 1])
    await start(lift.id)
    await act(raju, lift.id, 'hold', { holdReason: 'part' })
    w.later(5 * DAY)
    expect(await find({ lateOnly: true })).toEqual([3, 1])
    expect((await ramesh.api.tickets.list({ lateOnly: true })).total).toBe(2)
    await ramesh.api.tickets.setDefect({ ticketId: leak.id, defect: true })
    expect(await find({ defectOnly: true })).toEqual([1])
    // The committee looks over complaints, not over their neighbours' names and numbers.
    const committee = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], committee: true })
    for (const search of [meera.phone, 'Meera']) {
      expect((await find({ search })).length).toBeGreaterThan(0)
      expect((await committee.api.tickets.list({ search })).items).toEqual([])
    }
    expect((await committee.api.tickets.list({})).total).toBe(3)
  })

  it('show the crew their own numbers, with no average until there are five ratings', async () => {
    await past(900, { rating: 5 })
    await past(901, { rating: 5 })
    await past(902, { rating: 4, visits: 2 })
    await past(903, { rating: 3, resolvedAt: new Date(w.clock.getTime() + HOUR), heldMs: 0 })
    await past(904, { resolvedAt: atTime('2026-11-15', '10:00') })
    const few = await raju.api.tickets.myStats()
    expect(few).toMatchObject({ month: '2026-12', done: 4, onTimePct: 75, firstVisitPct: 75, rating: null, ratings: 4, ratingsNeeded: 1 })
    expect(few.latestRatings).toHaveLength(4)
    await past(905, { rating: 5 })
    expect(await raju.api.tickets.myStats()).toMatchObject({ done: 5, rating: 4.4, ratings: 5, ratingsNeeded: 0 })
    expect(await ramesh.api.tickets.myStats()).toMatchObject({ done: 0, onTimePct: null, firstVisitPct: null, rating: null })
  })
})
