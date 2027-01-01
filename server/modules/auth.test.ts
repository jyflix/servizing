import { beforeEach, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { newId, secretToken, sha256 } from '@shared/ids'
import { DAY, MINUTE } from '@shared/time'
import { createApp } from '../app'
import { checkPin, hashPin, isEasyPin } from '../core/pin'
import { schema } from '../db/client'
import { allJobs } from '../jobs'
import { message, World } from '../test/harness'

let w: World
beforeEach(async () => {
  w = await World.create()
  w.platform.revealCodes = true
})
const anyone = () => w.as(null)
/** A page that is open: what it has heard so far, and whether the server has ended the line. */
async function listen(token: string) {
  const res = await createApp(w.services).request('http://test/api/live', { headers: { authorization: `Bearer ${token}` } })
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
  let heard = ''
  const done = (async () => {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return true
      heard += value
    }
  })()
  return { heard: () => heard, done, close: () => reader.cancel() }
}

describe('signing in with a code', () => {
  it('works once, for the person who owns the number', async () => {
    const soc = await w.society()
    const { phone, name } = await w.person('admin', soc.id)
    const api = await anyone()
    const { shown } = await api.auth.requestCode({ phone: `+91 ${phone}` })
    const { token, isNew } = await api.auth.verifyCode({ phone, code: shown! })
    expect(isNew).toBe(false)
    const me = await (await w.as(token)).me.get()
    expect(me).toMatchObject({ user: { name }, active: { role: 'admin' }, society: { id: soc.id } })
    expect(await message(api.auth.verifyCode({ phone, code: shown! }))).toContain('expired')
  })
  it('gives up after five wrong tries and after ten minutes', async () => {
    const api = await anyone()
    const phone = '9811100001'
    const { shown } = await api.auth.requestCode({ phone })
    const wrong = shown === '111111' ? '222222' : '111111'
    for (let i = 0; i < 5; i++) expect(await message(api.auth.verifyCode({ phone, code: wrong }))).toContain('not right')
    expect(await message(api.auth.verifyCode({ phone, code: shown! }))).toContain('Too many wrong tries')
    const again = await api.auth.requestCode({ phone })
    w.later(11 * MINUTE)
    expect(await message(api.auth.verifyCode({ phone, code: again.shown! }))).toContain('expired')
  })
  it('judges five guesses and no more, however many are sent at the same moment', async () => {
    const api = await anyone()
    const phone = '9811100031'
    const { shown } = await api.auth.requestCode({ phone })
    const wrong = Array.from({ length: 40 }, (_, i) => String(200000 + i)).filter((c) => c !== shown)
    const said = await Promise.all(wrong.map((code) => message(api.auth.verifyCode({ phone, code }))))
    expect(said.filter((s) => s.includes('not right'))).toHaveLength(5)
    expect(await message(api.auth.verifyCode({ phone, code: shown! }))).toContain('Too many wrong tries')
  })
  it('limits how many codes one number can ask for', async () => {
    const api = await anyone()
    for (let i = 0; i < 6; i++) await api.auth.requestCode({ phone: '9811100002' })
    expect(await message(api.auth.requestCode({ phone: '9811100002' }))).toContain('Too many codes')
    // Asked for in the same moment it is still six: each one is a text message that somebody gets and somebody pays for.
    const atOnce = await Promise.all(Array.from({ length: 20 }, () => api.auth.requestCode({ phone: '9811100034' }).then(() => 'sent', (e: Error) => e.message)))
    expect(atOnce.filter((a) => a === 'sent')).toHaveLength(6)
  })
  it('never shows a code in production, and says so when texting is not set up', async () => {
    w.platform.revealCodes = false
    expect(await message((await anyone()).auth.requestCode({ phone: '9811100003' }))).toContain('joining link')
    const sent: string[] = []
    w.platform.sendSms = async (p) => void sent.push(p)
    expect(await (await anyone()).auth.requestCode({ phone: '9811100003' })).toEqual({ sent: true, shown: null })
    expect(sent).toEqual(['9811100003'])
  })
  it('explains a bad number in words', async () => {
    expect(await message((await anyone()).auth.requestCode({ phone: '12345' }))).toContain('10-digit mobile number')
  })
})

describe('PIN', () => {
  it('signs in with a PIN, refuses easy ones, and locks after repeated misses', async () => {
    const soc = await w.society()
    const guard = await w.person('guard', soc.id)
    expect(await message(guard.api.auth.setPin({ pin: '1111' }))).toContain('harder to guess')
    expect(await message(guard.api.auth.setPin({ pin: '1234' }))).toContain('harder to guess')
    await guard.api.auth.setPin({ pin: '4826' })
    const api = await anyone()
    expect((await api.auth.pinLogin({ phone: guard.phone, pin: '4826' })).token).toHaveLength(32)
    for (let i = 0; i < 5; i++) expect(await message(api.auth.pinLogin({ phone: guard.phone, pin: '0000' }))).toContain('do not match')
    expect(await message(api.auth.pinLogin({ phone: guard.phone, pin: '4826' }))).toContain('Too many wrong PINs')
  })
  it('stops somebody who comes back every quarter of an hour to guess on', async () => {
    const soc = await w.society()
    const guard = await w.person('guard', soc.id)
    await guard.api.auth.setPin({ pin: '4826' })
    const api = await anyone()
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      for (let i = 0; i < 25; i++) {
        if (i % 5 === 0) vi.advanceTimersByTime(16 * MINUTE)
        expect(await message(api.auth.pinLogin({ phone: guard.phone, pin: String(5000 + i) }))).toContain('do not match')
      }
      vi.advanceTimersByTime(16 * MINUTE)
      expect(await message(api.auth.pinLogin({ phone: guard.phone, pin: '4826' }))).toContain('Too many wrong PINs today')
      vi.advanceTimersByTime(DAY)
      expect((await api.auth.pinLogin({ phone: guard.phone, pin: '4826' })).token).toHaveLength(32)
    } finally {
      vi.useRealTimers()
    }
  })
  it('refuses the PINs people try first', () => {
    for (const pin of ['1111', '1122', '1212', '2580', '1234', '4321', '0987', '1985', '2001']) expect(isEasyPin(pin), pin).toBe(pin !== '2580')
    for (const pin of ['4826', '7391', '1357', '9042']) expect(isEasyPin(pin), pin).toBe(false)
  })
  it('does the same work for a number it does not know, so the time it takes gives nobody away', async () => {
    const work = vi.spyOn(crypto.subtle, 'deriveBits')
    const stored = await hashPin('4826')
    work.mockClear()
    expect([await checkPin('4826', stored), await checkPin('1357', stored), await checkPin('4826', null), await checkPin('4826', undefined)]).toEqual([true, false, false, false])
    expect(work.mock.calls.map(([how]) => (how as Pbkdf2Params).iterations)).toEqual([120_000, 120_000, 120_000, 120_000])
    work.mockRestore()
  })
})

describe('joining links', () => {
  /** One that lies somewhere, whatever has become of it or of whoever made it since. */
  const link = async (to: { userId: string; membershipId: string }, by?: { userId: string }) => {
    const token = secretToken()
    await w.db.insert(schema.invites).values({ id: newId('inv'), tokenHash: await sha256(token), userId: to.userId, membershipId: to.membershipId, createdBy: by?.userId, expiresAt: new Date(w.clock.getTime() + 7 * DAY) })
    return token
  }
  const OVER = 'This joining link has already been used or has expired.'
  it('signs the right person in once', async () => {
    const soc = await w.society()
    const p = await w.person('technician', soc.id, { name: 'Ramesh' })
    const token = await link(p, await w.person('admin', soc.id))
    const api = await anyone()
    expect(await api.auth.invite({ token })).toMatchObject({ state: 'open', name: 'Ramesh', role: 'Maintenance crew', society: 'GUL Greens' })
    const session = await api.auth.acceptInvite({ token })
    expect((await (await w.as(session.token)).me.get()).user.name).toBe('Ramesh')
    expect(await message(api.auth.acceptInvite({ token }))).toContain('already been used')
    expect((await api.auth.invite({ token })).state).toBe('used')
  })
  it('asks for a code from the person\'s own phone wherever codes can be texted', async () => {
    const soc = await w.society()
    const p = await w.person('guard', soc.id)
    const sent: { phone: string; code: string }[] = []
    w.platform.sendSms = async (phone, code) => void sent.push({ phone, code })
    const token = await link(p)
    const api = await anyone()
    expect(await api.auth.acceptInvite({ token })).toEqual({ token: null, sentTo: `${p.phone.slice(0, 2)}xxxxxx${p.phone.slice(8)}`, shown: null })
    expect(sent.map((s) => s.phone)).toEqual([p.phone])
    const wrong = sent[0]!.code === '111111' ? '222222' : '111111'
    expect(await message(api.auth.acceptInvite({ token, code: wrong }))).toContain('not right')
    const session = await api.auth.acceptInvite({ token, code: sent[0]!.code })
    expect((await (await w.as(session.token)).me.get()).user.name).toBe(p.name)
    expect(await message(api.auth.acceptInvite({ token, code: sent[0]!.code }))).toContain('already been used')
  })
  it('never leads into another role when the link itself is all there is to trust', async () => {
    const a = await w.society('ONE')
    const [p, admin] = [await w.person('guard', a.id), await w.person('admin', a.id)]
    const session = await (await anyone()).auth.acceptInvite({ token: await link(p, admin) })
    const me = await w.as(session.token)
    // Head office is added later. Whoever holds the first session must not be able to walk in.
    const hq = newId('mem')
    await w.db.insert(schema.memberships).values({ id: hq, userId: p.userId, orgId: w.orgId, societyId: null, role: 'hq' })
    expect(await message(me.me.switchTo({ membershipId: hq }))).toContain('sign in with your mobile number')
    expect(await message(me.auth.setPin({ pin: '4826' }))).toContain('sign in with your mobile number')
    expect(await message((await anyone()).auth.acceptInvite({ token: await link(p, admin) }))).toContain('You already use the app')
  })
  it('lets nobody be shut out: whoever runs all that somebody is can make a link that opens all of it', async () => {
    // As it is once the app is set up and no codes are sent: a link, and later a PIN, are the only ways in.
    w.platform.demo = false
    w.platform.revealCodes = false
    const [here, there] = [await w.society('ONE'), await w.society('TWO')]
    const [admin, hers, hq] = [await w.person('admin', here.id), await w.person('admin', there.id), await w.person('hq', null)]
    const open = async (token: string) => w.as((await (await anyone()).auth.acceptInvite({ token })).token)
    const raju = { name: 'Raju Kumar', phone: '9811100077' }
    const { id, token } = await admin.api.team.invite({ ...raju, role: 'guard' })
    const first = await open(token!)
    // He lives there as well, and only now has thought of a PIN. To sign out, as he was told before, would have been the end of it.
    await hers.api.people.addResident({ ...raju, unitId: there.units[0]!.id, relation: 'owner' })
    const flat = (await first.me.get()).hats.find((h) => h.role === 'resident')!.id
    for (const act of [() => first.auth.setPin({ pin: '4826' }), () => first.me.switchTo({ membershipId: flat })]) expect(await message(act())).toBe('Your joining link was for one role only. Ask the office for a new one that opens everything you do.')
    // Neither office runs both, so neither may open both.
    expect(await message(admin.api.team.reinvite({ id }))).toContain('ask head office to make the link')
    const byHand = await link({ userId: (await first.me.get()).user.id, membershipId: id }, admin)
    expect(await message((await anyone()).auth.acceptInvite({ token: byHand }))).toContain('If you have no PIN, ask head office')
    // Head office does. Whoever came in before is out, as with every second link.
    const both = await open((await (await w.as(hq.token, here.id)).team.reinvite({ id })).token)
    expect(await message(first.me.get())).toBe('Please sign in again.')
    expect(await both.me.get()).toMatchObject({ viaLink: false, active: { role: 'guard' } })
    await both.auth.setPin({ pin: '4826' })
    expect(await both.me.switchTo({ membershipId: flat })).toEqual({ role: 'resident' })
  })
  it('opens all that somebody is in one society when its admin makes it, and nothing of head office', async () => {
    const soc = await w.society()
    const admin = await w.person('admin', soc.id)
    const helpdesk = await w.person('helpdesk', soc.id)
    const p = await w.person('guard', soc.id)
    const flat = await w.hat(p, 'resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const api = await anyone()
    expect(await message(api.auth.acceptInvite({ token: await link(p, helpdesk) }))).toContain('You already use the app')
    const me = await w.as((await api.auth.acceptInvite({ token: await link(p, admin) })).token)
    expect(await me.me.switchTo({ membershipId: flat })).toEqual({ role: 'resident' })
    // A link that was made before they came to head office does not lead there, whoever made it.
    const boss = await w.person('hq', null)
    const old = await link(p, boss)
    const seat = newId('mem')
    await w.db.insert(schema.memberships).values({ id: seat, userId: p.userId, orgId: w.orgId, societyId: null, role: 'hq' })
    expect(await message(api.auth.acceptInvite({ token: old }))).toContain('You already use the app')
    // Somebody who made it and has left since runs nothing any more.
    const q = await w.person('guard', soc.id)
    await w.hat(q, 'resident', soc.id, { unitIds: [soc.units[1]!.id] })
    const late = await link(q, admin)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, admin.membershipId))
    expect(await message(api.auth.acceptInvite({ token: late }))).toContain('You already use the app')
  })
  it('dies with the first of them that is used, with a newer one and with a wrong number, whichever role it was made for', async () => {
    const soc = await w.society()
    const admin = await w.person('admin', soc.id)
    const api = await anyone()
    const raju = { name: 'Raju Kumar', phone: '9811100078' }
    const work = await admin.api.team.invite({ ...raju, role: 'guard' })
    const { id: residentId } = await admin.api.people.addResident({ ...raju, unitId: soc.units[0]!.id, relation: 'owner' })
    // The second opens his work as well, so nobody needs the first any more. It may have gone to the wrong chat.
    const home = await admin.api.people.inviteResident({ residentId })
    expect(await message(api.auth.acceptInvite({ token: work.token! }))).toContain(OVER)
    // So may both, when the number was wrong from the start.
    await admin.api.team.update({ id: work.id, phone: '9811100079' })
    expect(await message(api.auth.acceptInvite({ token: home.token }))).toContain(OVER)
    // Two that were made in the same moment are both good, until he is in.
    const [stray, his] = [await link({ userId: work.userId, membershipId: work.id }, admin), await link({ userId: work.userId, membershipId: work.id }, admin)]
    const me = await w.as((await api.auth.acceptInvite({ token: his })).token)
    expect(await message(api.auth.acceptInvite({ token: stray }))).toContain(OVER)
    expect((await me.me.get()).hats).toHaveLength(2)
  })
  it('opens nothing any more once whoever made it has gone, or may not make it now', async () => {
    const soc = await w.society()
    const [dev, neha, hq, desk] = [await w.person('admin', soc.id, { name: 'Dev' }), await w.person('admin', soc.id, { name: 'Neha' }), await w.person('hq', null), await w.person('helpdesk', soc.id)]
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const api = await anyone()
    const kept = await dev.api.team.reinvite({ id: neha.membershipId })
    const inSociety = await w.as(hq.token, soc.id)
    await inSociety.team.suspend({ id: dev.membershipId })
    expect((await api.auth.invite({ token: kept.token })).state).toBe('expired')
    expect(await message(api.auth.acceptInvite({ token: kept.token }))).toContain(OVER)
    // Nor one that he made in the very moment in which his role ended.
    expect(await message(api.auth.acceptInvite({ token: await link(neha, dev) }))).toContain(OVER)
    expect((await neha.api.me.get()).active!.role).toBe('admin')
    // The helpdesk looks after residents, not after the committee or the team.
    for (const who of [neha, desk]) expect(await message(api.auth.acceptInvite({ token: await link(who, desk) }))).toContain(OVER)
    const hers = await link(meera, desk)
    await w.db.update(schema.memberships).set({ committee: true }).where(eq(schema.memberships.id, meera.membershipId))
    expect(await message(api.auth.acceptInvite({ token: hers }))).toContain(OVER)
    await w.db.update(schema.memberships).set({ committee: false }).where(eq(schema.memberships.id, meera.membershipId))
    expect((await api.auth.acceptInvite({ token: hers })).token).toBeTruthy()
    // What an admin made is over as soon as they are one no more.
    const before = await neha.api.team.reinvite({ id: desk.membershipId })
    await inSociety.team.update({ id: neha.membershipId, role: 'supervisor' })
    expect((await api.auth.invite({ token: before.token })).state).toBe('expired')
  })
  it('opens nothing for a role that has ended since', async () => {
    const soc = await w.society()
    const [p, admin] = [await w.person('guard', soc.id), await w.person('admin', soc.id)]
    const token = await link(p, admin)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, p.membershipId))
    expect(await message((await anyone()).auth.acceptInvite({ token }))).toContain(OVER)
  })
  it('cannot be turned into a flat somewhere else by asking to join one', async () => {
    const work = await w.society('ONE')
    const home = await w.society('TWO')
    const p = await w.person('guard', work.id)
    const me = await w.as((await (await anyone()).auth.acceptInvite({ token: await link(p, await w.person('admin', work.id)) })).token)
    // The same person lives in another society, and is a resident there by now.
    await w.db.insert(schema.memberships).values({ id: newId('mem'), userId: p.userId, orgId: w.orgId, societyId: home.id, role: 'resident' })
    await w.db.insert(schema.residents).values({ id: newId('res'), societyId: home.id, unitId: home.units[0]!.id, userId: p.userId, name: p.name, relation: 'owner' })
    expect(await message(me.auth.joinFlat({ societyId: home.id, unitLabel: 'A-102', name: 'Raju', relation: 'family' }))).toContain('came in with a joining link')
    expect((await me.me.get()).active!.role).toBe('guard')
    // With their own number and PIN they may.
    await w.db.update(schema.users).set({ pinHash: await hashPin('4826') }).where(eq(schema.users.id, p.userId))
    const proven = await w.as((await (await anyone()).auth.pinLogin({ phone: p.phone, pin: '4826' })).token)
    await proven.auth.joinFlat({ societyId: home.id, unitLabel: 'A-102', name: 'Raju', relation: 'family' })
    expect((await proven.me.get()).active!.role).toBe('resident')
  })
  it('shuts out whoever opened the first link, once the right person has used the second', async () => {
    const soc = await w.society()
    const admin = await w.person('admin', soc.id)
    const first = await admin.api.team.invite({ name: 'Raju Kumar', phone: '9811100032', role: 'guard' })
    const api = await anyone()
    const theirs = (await api.auth.acceptInvite({ token: first.token! })).token!
    const stranger = await w.as(theirs)
    await stranger.auth.setPin({ pin: '4826' })
    await stranger.me.subscribePush({ endpoint: 'https://push.example/stranger', p256dh: 'k', auth: 'a' })
    const second = await admin.api.team.reinvite({ id: first.id })
    expect((await stranger.me.get()).active!.role).toBe('guard')
    const screen = (await createApp(w.services).request('http://test/api/live', { headers: { authorization: `Bearer ${theirs}` } })).body!.getReader()
    const raju = await w.as((await api.auth.acceptInvite({ token: second.token })).token)
    expect(await message(stranger.gate.board())).toBe('Please sign in again.')
    // The screen they had open falls silent now, and not at the next look in two minutes.
    let over = false
    while (!over) ({ done: over } = await screen.read())
    // Nor does their phone go on ringing with what happens here.
    await raju.me.subscribePush({ endpoint: 'https://push.example/raju', p256dh: 'k', auth: 'a' })
    await admin.api.care.raiseSos({ kind: 'fire' })
    await expect.poll(() => w.pushes.map((p) => p.endpoint)).toEqual(['https://push.example/raju'])
    expect(await message(api.auth.pinLogin({ phone: '9811100032', pin: '4826' }))).toContain('do not match')
    expect((await raju.me.get()).user.hasPin).toBe(false)
  })
  it('leaves a person who proved who they are signed in on their other phones', async () => {
    const soc = await w.society()
    const p = await w.person('guard', soc.id)
    await p.api.auth.setPin({ pin: '4826' })
    const sent: string[] = []
    w.platform.sendSms = async (_phone, code) => void sent.push(code)
    const api = await anyone()
    const token = await link(p)
    await api.auth.acceptInvite({ token })
    await api.auth.acceptInvite({ token, code: sent[0]! })
    expect((await p.api.me.get()).user.hasPin).toBe(true)
  })
})

describe('a newcomer', () => {
  it('proves a number, asks to join a flat, and waits for the office', async () => {
    const soc = await w.society('AMA')
    const desk = await w.person('helpdesk', soc.id)
    const api = await anyone()
    const phone = '9811100010'
    const { shown } = await api.auth.requestCode({ phone })
    const { token, isNew } = await api.auth.verifyCode({ phone, code: shown! })
    expect(isNew).toBe(true)
    const newcomer = await w.as(token)
    expect(await newcomer.me.get()).toMatchObject({ active: null, society: null, hats: [] })
    expect((await newcomer.auth.findSociety({ query: 'ama' })).map((s) => s.id)).toContain(soc.id)
    expect(await message(newcomer.auth.joinFlat({ societyId: soc.id, unitLabel: 'Z-999', name: 'Kavya Rao', relation: 'tenant' }))).toContain('no flat Z-999')
    // Written the way people do.
    await newcomer.auth.joinFlat({ societyId: soc.id, unitLabel: 'flat 101 a', name: 'Kavya Rao', relation: 'tenant' })
    expect(await newcomer.me.get()).toMatchObject({ waiting: true, homes: [{ label: 'A-101', status: 'pending' }] })
    const asked = (await desk.api.me.notifications({})).items[0]!
    expect(asked.title).toBe('Kavya Rao wants to join A-101')
    expect(asked.link).toBe(`/people/requests?id=${(await desk.api.people.requests()).items[0]!.id}`)
    // Until the office answers there is nothing to see, but help is always there.
    for (const peek of [() => newcomer.community.notices({}), () => newcomer.people.directory({}), () => newcomer.tickets.common({}), () => newcomer.gate.board()]) expect(await message(peek())).toMatch(/has to confirm your flat|does not allow/)
    expect((await newcomer.care.mySos()).open).toEqual([])
    await newcomer.care.raiseSos({ kind: 'medical' })
  })
  it('waits once for a flat, however often it is asked for, and can come back after leaving', async () => {
    const soc = await w.society()
    const p = await w.person('resident', soc.id)
    const flat = soc.units[0]!
    const ask = () => p.api.auth.joinFlat({ societyId: soc.id, unitLabel: flat.label, name: 'Kavya Rao', relation: 'tenant' })
    const rows = () => w.db.select({ status: schema.residents.status }).from(schema.residents).where(eq(schema.residents.userId, p.userId))
    await Promise.all([ask(), ask()])
    expect(await rows()).toEqual([{ status: 'pending' }])
    await w.db.update(schema.residents).set({ status: 'moved_out' }).where(eq(schema.residents.userId, p.userId))
    await Promise.all([ask(), ask()])
    expect((await rows()).map((r) => r.status).sort()).toEqual(['moved_out', 'pending'])
  })
})

describe('a society that is still being set up', () => {
  it('cannot be joined or looked into by somebody who knows its id', async () => {
    const soc = await w.society()
    await w.db.update(schema.societies).set({ status: 'onboarding' }).where(eq(schema.societies.id, soc.id))
    const p = await w.person('resident', (await w.society('TWO')).id)
    expect(await p.api.auth.societyTowers({ societyId: soc.id })).toEqual([])
    expect(await message(p.api.auth.joinFlat({ societyId: soc.id, unitLabel: 'A-101', name: 'Kavya Rao', relation: 'owner' }))).toBe('We could not find that society.')
  })
})

describe('sessions', () => {
  it('ends on sign-out and when it expires', async () => {
    const soc = await w.society()
    const p = await w.person('admin', soc.id)
    w.later(91 * DAY)
    expect(await message(p.api.me.get())).toBe('Please sign in again.')
    const q = await w.person('admin', soc.id)
    await q.api.auth.logout()
    expect(await message(q.api.me.get())).toBe('Please sign in again.')
  })
  it('never ends for someone who keeps using the app', async () => {
    const soc = await w.society()
    const p = await w.person('admin', soc.id)
    for (let month = 0; month < 6; month++) {
      w.later(30 * DAY)
      expect((await p.api.me.get()).user.name).toBe(p.name)
    }
    const app = createApp(w.services)
    w.later(20 * DAY)
    const res = await app.request('http://test/api/trpc/me.get', { headers: { cookie: `chowk_session=${p.token}` } })
    expect(res.headers.get('set-cookie')).toContain(`chowk_session=${p.token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${90 * 86_400}`)
  })
  it('stops working the moment a person is suspended', async () => {
    const soc = await w.society()
    const g = await w.person('guard', soc.id)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, g.membershipId))
    expect(await message(g.api.gate.board())).toContain('no longer have access')
  })
  it('switches between hats, but only your own', async () => {
    const a = await w.society('ONE')
    const b = await w.society('TWO')
    const p = await w.person('resident', a.id, { unitIds: [a.units[0]!.id] })
    const second = newId('mem')
    await w.db.insert(schema.memberships).values({ id: second, userId: p.userId, orgId: w.orgId, societyId: b.id, role: 'admin' })
    expect(await p.api.me.switchTo({ membershipId: second })).toEqual({ role: 'admin' })
    expect((await p.api.me.get()).society!.id).toBe(b.id)
    const other = await w.person('admin', a.id)
    expect(await message(p.api.me.switchTo({ membershipId: other.membershipId }))).toContain('no longer have that role')
  })
  it('goes on in another role when the one that was on has ended', async () => {
    const soc = await w.society()
    const anil = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const job = await w.hat(anil, 'supervisor', soc.id)
    // His family moves out, and the role goes with the flat. He still has his job, and its alarms.
    await w.db.delete(schema.memberships).where(eq(schema.memberships.id, anil.membershipId))
    expect((await anil.api.me.get()).active).toMatchObject({ id: job, role: 'supervisor' })
    expect((await anil.api.care.active()).alerts).toEqual([])
    // A joining link is for one role. When that is over there is no other.
    const ravi = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })
    await w.hat(ravi, 'supervisor', soc.id)
    await w.db.update(schema.sessions).set({ viaLink: true }).where(eq(schema.sessions.userId, ravi.userId))
    await w.db.delete(schema.memberships).where(eq(schema.memberships.id, ravi.membershipId))
    expect((await ravi.api.me.get()).active).toBeNull()
  })
})

describe('first start', () => {
  it('creates one head office, with the key from the log, once', async () => {
    const f = await World.create({ fresh: true })
    f.platform.setupKey = 'KEY123'
    const api = await f.as(null)
    expect((await api.auth.status()).setupNeeded).toBe(true)
    const form = { orgName: 'Vriksha Homes', name: 'Arjun Mehta', phone: '9811100020', pin: '4826' }
    expect(await message(api.auth.setup({ ...form, setupKey: 'nope' }))).toContain('setup key')
    expect(await message(api.auth.setup({ ...form, pin: '1234', setupKey: 'KEY123' }))).toContain('harder to guess')
    const { token } = await api.auth.setup({ ...form, setupKey: 'KEY123' })
    expect((await (await f.as(token)).me.get()).active!.role).toBe('hq')
    expect(await message(api.auth.setup({ ...form, setupKey: 'KEY123' }))).toContain('already set up')
    expect((await api.auth.status()).setupNeeded).toBe(false)
  })
})

describe('over HTTP', () => {
  it('sets a cookie the page cannot read, and refuses writes from other sites', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const g = await w.person('guard', soc.id)
    await g.api.auth.setPin({ pin: '4826' })
    const post = (headers: Record<string, string>) =>
      app.request('http://chowk.test/api/trpc/auth.pinLogin', { method: 'POST', headers: { 'content-type': 'application/json', host: 'chowk.test', ...headers }, body: JSON.stringify({ json: { phone: g.phone, pin: '4826' } }) })
    const res = await post({ origin: 'http://chowk.test' })
    expect(res.status).toBe(200)
    expect(res.headers.get('set-cookie')).toMatch(/chowk_session=\w{32}; Path=\/; HttpOnly; SameSite=Lax/)
    // `null` is what a page in a sandbox says about itself.
    for (const origin of ['http://evil.test', 'null', '::::']) expect((await post({ origin })).status, origin).toBe(403)
    expect((await app.request('/api/nothing')).status).toBe(404)
    expect((await app.request('/api/health')).status).toBe(200)
  })
  it('answers what it cannot read in words, and never with what went wrong inside', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const g = await w.person('guard', soc.id)
    const headers = { 'content-type': 'application/json', authorization: `Bearer ${g.token}` }
    const post = async (procedure: string, body: unknown) => {
      const res = await app.request(`http://test/api/trpc/${procedure}`, { method: 'POST', headers, body: typeof body === 'string' ? body : JSON.stringify(body) })
      return { status: res.status, message: ((await res.json()) as { error: { json: { message: string } } }).error.json.message }
    }
    const unread = { status: 400, message: 'We could not read that. Please reload the page and try again.' }
    expect(await post('gate.checkCode', '{bad')).toEqual(unread)
    expect(await post('gate.checkCode', { json: { code: '123456' }, meta: { values: { code: ['nonsense'] } } })).toEqual(unread)
    expect(await post('gate.checkCode', `{"json":{"code":${'['.repeat(5000)}${']'.repeat(5000)}}}`)).toEqual(unread)
    // A null character and half an emoji are fine in JSON and in nothing behind it.
    const strange = { status: 400, message: 'There is a sign in that text that we cannot keep. Please type it again.' }
    expect(await post('gate.keepParcel', { json: { unitId: soc.units[0]!.id, courier: 'Blue\u0000Dart' } })).toEqual(strange)
    expect(await post('security.addLog', { json: { kind: 'key_out', detail: { key: 'Pump \ud83d', person: 'Raju' } } })).toEqual(strange)
    const far = await app.request(`http://test/api/trpc/gate.log?input=${encodeURIComponent(JSON.stringify({ json: { before: '+275760-09-13T00:00:00.000Z' }, meta: { values: { before: ['Date'] } } }))}`, { headers })
    expect([far.status, await far.text()]).toEqual([400, expect.stringContaining('Check the date.')])
    // A cookie that is not ours is no session, and no reason to fall over.
    expect((await app.request('http://test/api/trpc/auth.status', { headers: { cookie: 'chowk_session=%E0%A4%A' } })).status).toBe(200)
    // More calls in one address than any page of ours makes.
    expect((await app.request(`http://test/api/trpc/${Array(21).fill('auth.status').join(',')}?batch=1`)).status).toBe(400)
    for (const id of ['a%00b', '..%2f..%2fetc', '%E0%A4%A']) expect((await app.request(`http://test/api/files/${id}`, { headers })).status, id).toBe(404)
  })
  it('streams only what the listener may see', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const guard = await w.person('guard', soc.id)
    expect((await app.request('/api/live')).status).toBe(401)
    const res = await app.request('/api/live', { headers: { authorization: `Bearer ${meera.token}` } })
    const reader = res.body!.getReader()
    const read = async () => new TextDecoder().decode((await reader.read()).value)
    expect(await read()).toContain('event: hello')
    await guard.api.gate.askFlat({ unitIds: [soc.units[1]!.id], kind: 'guest', name: 'Not hers' })
    await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit' })
    const first = await read()
    expect(first).toContain('Rohit')
    expect(first).not.toContain('Not hers')
    await reader.cancel()
    expect(w.bus.size).toBe(1)
  })
  it('stops telling someone who has been suspended, and tells someone who has just been given a flat', async () => {
    const soc = await w.society()
    const guard = await w.person('guard', soc.id)
    const newcomer = await w.person('resident', soc.id)
    const post = await listen(guard.token)
    const home = await listen(newcomer.token)
    const unit = soc.units[0]!
    const ring = () => w.bus.publish({ type: 'ring', orgId: w.orgId, societyId: soc.id, touch: ['gate'], to: { roles: ['guard'], unitIds: [unit.id] }, data: { visit: 'v1' } })
    const about = (userId: string) => w.bus.publish({ type: 'refresh', orgId: w.orgId, societyId: soc.id, touch: ['me'], to: { userIds: [userId] } })

    await w.db.insert(schema.residents).values({ id: newId('res'), societyId: soc.id, unitId: unit.id, userId: newcomer.userId, name: newcomer.name, relation: 'tenant', status: 'active' })
    about(newcomer.userId)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, guard.membershipId))
    about(guard.userId)
    expect(await post.done).toBe(true)
    ring()
    await vi.waitFor(() => expect(home.heard()).toContain('"ring"'))
    expect(post.heard()).not.toContain('"ring"')
    await home.close()
  })
  it('follows somebody who changes their role, and stops telling the pages they left open when they sign out', async () => {
    const soc = await w.society()
    const unit = soc.units[0]!
    const meera = await w.person('resident', soc.id, { unitIds: [unit.id] })
    const accounts = newId('mem')
    await w.db.insert(schema.memberships).values({ id: accounts, userId: meera.userId, orgId: w.orgId, societyId: soc.id, role: 'accountant' })
    const ring = (name: string) => w.bus.publish({ type: 'ring', orgId: w.orgId, societyId: soc.id, touch: ['gate'], to: { unitIds: [unit.id] }, data: { name } })
    const money = (area: 'billing' | 'expenses') => w.bus.publish({ type: 'refresh', orgId: w.orgId, societyId: soc.id, touch: [area], to: { roles: ['accountant'] } })
    const page = await listen(meera.token)
    ring('Rohit')
    await vi.waitFor(() => expect(page.heard()).toContain('Rohit'))

    await meera.api.me.switchTo({ membershipId: accounts })
    await vi.waitFor(() => {
      money('billing')
      expect(page.heard()).toContain('"billing"')
    })
    // The page has been told as well, so that it shows the role it now speaks for.
    expect(page.heard()).toContain('"touch":["me"]')
    ring('Kabir')
    money('expenses')
    await vi.waitFor(() => expect(page.heard()).toContain('"expenses"'))
    expect(page.heard()).not.toContain('Kabir')

    await meera.api.auth.logout()
    expect(await page.done).toBe(true)
  })
  it('puts a lost phone out from another one, and leaves the one in hand as it is', async () => {
    const soc = await w.society()
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const arun = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })
    const token = secretToken()
    await w.db.insert(schema.sessions).values({ id: await sha256(token), userId: meera.userId, userAgent: 'Mozilla/5.0 (Linux; Android 15; Mobile)', createdAt: w.clock, lastSeenAt: w.clock, expiresAt: new Date(w.clock.getTime() + 30 * DAY) })
    const lost = await w.as(token)
    const ring = (who: string) => ({ endpoint: `https://push.example/${who}`, p256dh: 'k', auth: 'a' })
    await meera.api.me.subscribePush(ring('in-hand'))
    await lost.me.subscribePush(ring('lost'))
    await arun.api.me.subscribePush(ring('neighbour'))
    expect(await meera.api.me.otherDevices()).toEqual([{ device: 'android', lastSeenAt: w.clock }])
    expect(await meera.api.me.signOutOthers({ endpoint: ring('in-hand').endpoint })).toEqual({ signedOut: 1 })
    expect(await message(lost.me.get())).toContain('sign in again')
    const ringing = async (p: typeof meera) => (await w.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, p.userId))).map((s) => s.endpoint)
    expect([await ringing(meera), await ringing(arun)]).toEqual([[ring('in-hand').endpoint], [ring('neighbour').endpoint]])
    expect(await meera.api.me.otherDevices()).toEqual([])
    expect((await meera.api.me.get()).user.name).toBe(meera.name)
    expect((await arun.api.me.get()).user.name).toBe(arun.name)
  })
  it('stops ringing a phone on which nobody has opened the app for ninety days', async () => {
    const soc = await w.society()
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const token = secretToken()
    await w.db.insert(schema.sessions).values({ id: await sha256(token), userId: meera.userId, createdAt: w.clock, lastSeenAt: w.clock, expiresAt: new Date(w.clock.getTime() + 90 * DAY) })
    await (await w.as(token)).me.subscribePush({ endpoint: 'https://push.example/passed-on', p256dh: 'k', auth: 'a' })
    for (let i = 0; i < 10; i++) {
      w.later(10 * DAY)
      await meera.api.me.subscribePush({ endpoint: 'https://push.example/in-hand', p256dh: 'k', auth: 'a' })
      await allJobs.find((j) => j.name === 'privacy.purge')!.run(w.services)
    }
    const ringing = await w.db.select().from(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.userId, meera.userId))
    expect(ringing.map((s) => s.endpoint)).toEqual(['https://push.example/in-hand'])
  })
  it('stores photos by what they are, not what they claim, and shows them only to those concerned', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const guard = await w.person('guard', soc.id)
    const meera = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id] })
    const arun = await w.person('resident', soc.id, { unitIds: [soc.units[1]!.id] })
    const send = (body: Uint8Array) => app.request('/api/files?kind=visitor', { method: 'POST', headers: { authorization: `Bearer ${guard.token}`, 'content-type': 'image/jpeg' }, body: body as BodyInit })
    expect((await send(new TextEncoder().encode('<script>alert(1)</script>'))).status).toBe(415)
    const { id } = (await (await send(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]))).json()) as { id: string }
    await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit', photoId: id })
    const open = async (token: string) => (await app.request(`/api/files/${id}`, { headers: { authorization: `Bearer ${token}` } })).status
    expect(await open(meera.token)).toBe(200)
    expect(await open(arun.token)).toBe(404)
    // The next family must not see who used to visit, and an owner who has let the flat must not either.
    const { residents } = schema
    await w.db.update(residents).set({ livesHere: false }).where(eq(residents.userId, meera.userId))
    w.later(DAY)
    const kavya = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], relation: 'tenant' })
    expect([await open(meera.token), await open(kavya.token), await open(guard.token)]).toEqual([404, 404, 200])
  })

  it('takes nothing but a face from somebody the office has not confirmed', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    const send = async (kind: string) => {
      const res = await app.request(`/api/files?kind=${kind}&name=me%00.jpg`, { method: 'POST', headers: { authorization: `Bearer ${newcomer.token}` }, body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]) })
      return { status: res.status, id: ((await res.json()) as { id?: string }).id }
    }
    expect((await send('ticket')).status).toBe(403)
    const face = await send('avatar')
    expect(face.status).toBe(200)
    await newcomer.api.me.update({ photoId: face.id })
    const guard = await w.person('guard', soc.id)
    expect(await message(guard.api.me.update({ photoId: face.id }))).toContain('did not upload properly')
  })

  it('keeps papers for owners to owners and the committee', async () => {
    const app = createApp(w.services)
    const soc = await w.society()
    const flat = { unitIds: [soc.units[0]!.id] }
    const admin = await w.person('admin', soc.id)
    const owner = await w.person('resident', soc.id, flat)
    const tenant = await w.person('resident', soc.id, { ...flat, relation: 'tenant' })
    const overseer = await w.person('resident', soc.id, { ...flat, relation: 'family', committee: true })
    const paper = async (audience: 'owners' | 'staff' | 'residents') => {
      const res = await app.request('/api/files?kind=document&name=a.pdf', { method: 'POST', headers: { authorization: `Bearer ${admin.token}` }, body: new TextEncoder().encode('%PDF-1.7') })
      const { id } = (await res.json()) as { id: string }
      await admin.api.community.addDocument({ title: audience, category: 'accounts', fileId: id, audience })
      return Promise.all([owner, tenant, overseer].map(async (p) => (await app.request(`/api/files/${id}`, { headers: { authorization: `Bearer ${p.token}` } })).status))
    }
    expect(await paper('owners')).toEqual([200, 404, 200])
    expect(await paper('staff')).toEqual([404, 404, 404])
    expect(await paper('residents')).toEqual([200, 200, 200])
  })
})
