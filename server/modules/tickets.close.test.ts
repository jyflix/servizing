import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { defaultSettings } from '@shared/settings'
import { deadlines } from '@shared/sla'
import { DAY, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message } from '../test/harness'
import { act, audits, finish, give, inbox, kinds, meanwhile, meera, photo, priya, raise, raiseCommon, raju, ramesh, setUp, soc, start, TOO_LATE, w } from './tickets.testkit'

beforeEach(setUp)

describe('nobody closes their own work', () => {
  it('stops the crew, whatever else they are allowed to do', async () => {
    const t = await finish((await raise()).id)
    expect(await message(act(raju, t.id, 'close'))).toContain('You cannot close your own work')
    // A supervisor who does the job has desk rights too. They still cannot sign off their own repair.
    const own = await finish((await raise()).id, ramesh)
    expect(own.you).toEqual({ worker: true, desk: true, owner: false })
    expect(own.can).toEqual(['reopen'])
    expect(await message(act(ramesh, own.id, 'close', { note: 'Looks fine to me' }))).toContain('You cannot close your own work')
    expect((await act(priya, own.id, 'close', { note: 'Meera said yes on the phone' })).status).toBe('closed')
  })

  it('stops whoever said it was done, and whoever started it, even after the job changed hands', async () => {
    const t = await raise()
    await start(t.id)
    await act(ramesh, t.id, 'resolve', { note: 'Raju phoned to say it is done', photoIds: [await photo(ramesh)] })
    expect(await message(act(ramesh, t.id, 'close', { note: 'Done' }))).toContain('You cannot close your own work')
    const shared = await raiseCommon({ category: 'garden', sub: 'lawn' })
    await start(shared.id, ramesh)
    await act(ramesh, shared.id, 'hold', { holdReason: 'part' })
    await give(shared.id)
    await act(raju, shared.id, 'start')
    await act(raju, shared.id, 'resolve', { note: 'Cut', photoIds: [await photo(raju)] })
    expect(await message(act(ramesh, shared.id, 'close'))).toContain('You cannot close your own work')
    expect((await act(priya, shared.id, 'close')).status).toBe('closed')
  })

  it('stops whoever has the job, even if they never pressed a button on it', async () => {
    const t = await raiseCommon()
    await give(t.id, ramesh)
    await act(priya, t.id, 'hold', { holdReason: 'part' })
    await act(priya, t.id, 'resume')
    await act(priya, t.id, 'resolve', { note: 'Ramesh says it is done', photoIds: [await photo(priya)] })
    for (const who of [ramesh, priya]) expect(await message(act(who, t.id, 'close'))).toContain('You cannot close your own work')
    expect((await act(meera, t.id, 'close')).status).toBe('closed')
  })

  it('stops a plumber who also lives in the flat from confirming as the resident', async () => {
    const t = await raise()
    await w.db.insert(schema.residents).values({ id: newId('res'), societyId: soc.id, unitId: soc.units[0]!.id, userId: raju.userId, name: 'Raju', relation: 'tenant' })
    const membershipId = newId('mem')
    await w.db.insert(schema.memberships).values({ id: membershipId, userId: raju.userId, orgId: w.orgId, societyId: soc.id, role: 'resident' })
    await give(t.id)
    await raju.api.me.switchTo({ membershipId })
    // Not even before he starts: he would only have to read the code to himself.
    expect((await raju.api.tickets.get({ ticketId: t.id })).closeCode).toBeNull()
    await raju.api.me.switchTo({ membershipId: raju.membershipId })
    await act(raju, t.id, 'start')
    await act(raju, t.id, 'resolve', { note: 'Changed the washer', photoIds: [await photo(raju)] })
    await raju.api.me.switchTo({ membershipId })
    const seen = await raju.api.tickets.get({ ticketId: t.id })
    expect(seen).toMatchObject({ can: ['reopen'], canRate: false })
    expect(await message(act(raju, t.id, 'close'))).toContain('You cannot close your own work')
    expect(await message(raju.api.tickets.rate({ ticketId: t.id, stars: 5, thanks: 'neat' }))).toContain('Only the person this work was done for')
  })

  it('stops one crew member from closing for another', async () => {
    const vijay = await w.person('technician', soc.id, { name: 'Vijay' })
    const t = await raiseCommon({ category: 'garden', sub: 'lawn' }, vijay)
    await finish(t.id)
    expect(await message(act(vijay, t.id, 'close'))).toBe('Only the resident or the helpdesk can close a job.')
    expect((await vijay.api.tickets.get({ ticketId: t.id })).can).toEqual(['reopen'])
  })

  it('lets the desk confirm shared areas, or the resident who reported it', async () => {
    const t = await finish((await raiseCommon()).id)
    for (const who of [ramesh, priya]) expect((await inbox(who)).at(-1)).toMatchObject({ kind: 'ticket_resolved', title: 'Is it fixed?' })
    expect((await act(priya, t.id, 'close')).status).toBe('closed')
    const again = await finish((await raiseCommon()).id)
    expect((await act(meera, again.id, 'close')).status).toBe('closed')
    expect(await audits('ticket.close')).toEqual([])
  })

  it('lets the desk close for a silent resident with a note, on the record', async () => {
    const t = await finish((await raise({}, priya)).id)
    // Priya typed this in for Meera, which does not make her the one to confirm it.
    expect(await message(act(priya, t.id, 'close'))).toContain('Write how you know it is fixed')
    await act(priya, t.id, 'close', { note: 'Meera confirmed by phone' })
    expect(await audits('ticket.close')).toEqual(["Priya Nair closed complaint #1 (Leaking tap or pipe, A-101) without the resident's confirmation: Meera confirmed by phone"])
    expect((await inbox(meera)).at(-1)).toMatchObject({ kind: 'ticket_closed', body: 'The office closed it. Not fixed? You can reopen it for 7 days.' })
  })
})

describe('the closing code', () => {
  const wrong = (code: string) => (code === '1234' ? '4321' : '1234')

  it('finishes and closes in one step when the resident reads it out', async () => {
    const t = await raise()
    await start(t.id)
    const { closeCode } = await meera.api.tickets.get({ ticketId: t.id })
    expect(closeCode).toMatch(/^\d{4}$/)
    const done = await act(raju, t.id, 'resolve', { note: 'New washer', photoIds: [await photo(raju)], code: closeCode! })
    expect(done).toMatchObject({ status: 'closed', closedWithCode: true, resolvedAt: w.clock, closedAt: w.clock })
    expect(done.events.slice(-2).map((e) => e.kind)).toEqual(['resolved', 'closed'])
    expect((await inbox(meera)).at(-1)).toMatchObject({ kind: 'ticket_closed', body: 'Closed with your code. Not fixed? You can reopen it for 7 days.' })
  })

  it('tells "fixed" before "closed", also when the clock runs on in between', async () => {
    const t = await raise()
    await start(t.id)
    const code = (await meera.api.tickets.get({ ticketId: t.id })).closeCode!
    const photoIds = [await photo(raju)]
    w.platform.now = () => (w.later(5), new Date(w.clock))
    const done = await act(raju, t.id, 'resolve', { note: 'New washer', photoIds, code })
    expect(done.events.slice(-2).map((e) => e.kind)).toEqual(['resolved', 'closed'])
  })

  it('changes nothing when it is wrong, stops guessing, and leaves another way to finish', async () => {
    const t = await raise()
    await start(t.id)
    const code = (await meera.api.tickets.get({ ticketId: t.id })).closeCode!
    const tryCode = async (c: string) => act(raju, t.id, 'resolve', { note: 'New washer', photoIds: [await photo(raju)], code: c })
    for (let i = 0; i < 5; i++) expect(await message(tryCode(wrong(code)))).toContain('That code is not right')
    expect(await message(tryCode(code))).toContain('Too many wrong codes')
    expect(await meera.api.tickets.get({ ticketId: t.id })).toMatchObject({ status: 'in_progress', resolvedAt: null, photos: [] })
    expect((await audits('ticket.wrong_code'))[0]).toBe('Raju Kumar entered a wrong closing code for complaint #1, A-101')
    expect((await act(raju, t.id, 'resolve', { note: 'New washer', photoIds: [await photo(raju)] })).status).toBe('resolved')
    // Finished without it, so there is nobody left to read it to: the resident confirms with a tap.
    expect((await meera.api.tickets.get({ ticketId: t.id })).closeCode).toBeNull()
  })

  it('is seen by the flat and nobody else, anywhere', async () => {
    const t = await raise({}, priya)
    await start(t.id)
    const code = (await meera.api.tickets.get({ ticketId: t.id })).closeCode!
    const admin = await w.person('admin', soc.id)
    const committee = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id], committee: true })
    const hq = await w.as((await w.person('hq', null)).token, soc.id)
    for (const api of [raju.api, ramesh.api, priya.api, admin.api, committee.api, hq]) {
      const seen = await api.tickets.get({ ticketId: t.id })
      expect(seen.closeCode).toBeNull()
      expect(JSON.stringify(seen)).not.toContain(`"${code}"`)
    }
    const lists = [await ramesh.api.tickets.board(), await ramesh.api.tickets.list({}), await raju.api.tickets.jobs(), await meera.api.tickets.mine({})]
    for (const list of lists) expect(JSON.stringify(list)).not.toMatch(/closeCode/)
  })

  it('does not exist for shared areas or for other steps', async () => {
    const t = await raiseCommon()
    await start(t.id)
    expect((await meera.api.tickets.get({ ticketId: t.id })).closeCode).toBeNull()
    expect(await message(act(raju, t.id, 'resolve', { note: 'Done', photoIds: [await photo(raju)], code: '1234' }))).toContain('no code for shared areas')
    const flat = await finish((await raise()).id)
    expect(await message(act(priya, flat.id, 'close', { code: '1234' }))).toContain('only for finishing')
  })
})

describe('reopening', () => {
  it('is one tap, on the same complaint, with a fresh promise and a new code', async () => {
    const t = await raise()
    const { closeCode } = t
    await finish(t.id)
    await act(meera, t.id, 'close')
    await meera.api.tickets.rate({ ticketId: t.id, stars: 2 })
    w.later(3 * DAY)
    const again = await act(meera, t.id, 'reopen')
    expect(again).toMatchObject({ id: t.id, number: 1, status: 'new', reopens: 1, assignee: null, resolvedAt: null, closedAt: null, respondedAt: null, fixNote: '', rating: null, createdAt: t.createdAt, clockFrom: w.clock })
    expect({ respondBy: again.respondBy, resolveBy: again.resolveBy }).toEqual(deadlines(w.clock, 'plumbing', 'normal', defaultSettings()))
    expect(again.closeCode).toMatch(/^\d{4}$/)
    expect(again.closeCode).not.toBe(closeCode)
    expect((await inbox(raju)).at(-1)).toMatchObject({ kind: 'ticket_reopened', title: 'Reopened: Leaking tap or pipe' })
    expect((await kinds(ramesh)).at(-1)).toBe('ticket_reopened')
    // Last time's photo does not prove this repair.
    await start(t.id)
    expect(await message(act(raju, t.id, 'resolve', { note: 'Properly this time' }))).toBe('Add a photo of the finished work.')
  })

  it('forgets the visit time that has passed', async () => {
    const t = await raise({ slot: { from: new Date(w.clock.getTime() + 5 * DAY), to: new Date(w.clock.getTime() + 5 * DAY + 60 * MINUTE) } })
    await finish(t.id)
    const again = await act(meera, t.id, 'reopen')
    expect(again).toMatchObject({ slotFrom: null, slotTo: null, dueAt: deadlines(w.clock, 'plumbing', 'normal', defaultSettings()).resolveBy })
  })

  it('is open for the days the society allows, then asks for a new complaint', async () => {
    const t = await finish((await raise()).id)
    expect(await act(meera, t.id, 'close')).toMatchObject({ reopenUntil: new Date(w.clock.getTime() + 7 * DAY) })
    w.later(7 * DAY + MINUTE)
    for (const who of [meera, priya]) expect(await message(act(who, t.id, 'reopen'))).toBe('This was closed more than 7 days ago. Please raise a new complaint.')
    expect((await meera.api.tickets.get({ ticketId: t.id })).can).toEqual([])
  })

  it('lets one of two people win when one confirms and the other reopens', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const t = await finish((await raise()).id)
    meanwhile(() => act(dev, t.id, 'reopen'))
    expect(await message(act(meera, t.id, 'close'))).toBe(TOO_LATE)
    expect((await meera.api.tickets.get({ ticketId: t.id })).status).toBe('new')
  })
})

describe('rating', () => {
  it('is one honest answer per repair from the people it was for', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const t = await raise({}, priya)
    expect(await message(meera.api.tickets.rate({ ticketId: t.id, stars: 5 }))).toBe('You can rate this once it is fixed.')
    await finish(t.id)
    // Priya only typed it in, and the crew do not mark themselves or each other.
    for (const who of [priya, raju, ramesh]) expect(await message(who.api.tickets.rate({ ticketId: t.id, stars: 5 }))).toContain('Only the person this work was done for')
    expect(await message(meera.api.tickets.rate({ ticketId: t.id, stars: 6 }))).toContain('one to five stars')
    expect((await meera.api.tickets.get({ ticketId: t.id })).canRate).toBe(true)
    meanwhile(() => dev.api.tickets.rate({ ticketId: t.id, stars: 4, note: 'Quick' }))
    expect(await message(meera.api.tickets.rate({ ticketId: t.id, stars: 1 }))).toBe('This job has already been rated.')
    expect(await meera.api.tickets.get({ ticketId: t.id })).toMatchObject({ rating: 4, ratingNote: 'Quick', canRate: false })
    // A second repair earns a second answer.
    await act(meera, t.id, 'reopen')
    await finish(t.id)
    expect((await meera.api.tickets.rate({ ticketId: t.id, stars: 5 })).rating).toBe(5)
  })

  it('can carry a thank-you card, which reaches the person who did the work', async () => {
    const t = await finish((await raise()).id)
    await meera.api.tickets.rate({ ticketId: t.id, stars: 5, thanks: 'neat' })
    expect((await inbox(raju)).at(-1)).toMatchObject({ kind: 'kudos', title: 'Meera Rao says thank you', body: 'साफ़-सुथरा काम. Neat work.' })
    expect((await raju.api.tickets.myStats()).kudos).toMatchObject({ total: 1, byKind: [{ kind: 'neat', n: 1 }], latest: [{ from: 'Meera Rao', kind: 'neat' }] })
  })
})
