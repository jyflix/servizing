import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import type { LiveEvent } from '@shared/live'
import { defaultSettings } from '@shared/settings'
import { HOUR } from '@shared/time'
import { createApp } from '../app'
import { schema } from '../db/client'
import { upload, type Person } from '../test/furnish'
import { message, World } from '../test/harness'

/** People are more than one thing. Whoever stands at their gate does not know which of them the app is on. */
let w: World
let soc: Awaited<ReturnType<World['society']>>
let other: Awaited<ReturnType<World['society']>>
let guard: Person
/** Works in the office of the society she lives in, and has the app on that. */
let meera: Person
let office: string
/** Lives in two societies, and has the app on the other one. */
let dev: Person

beforeEach(async () => {
  w = await World.create()
  soc = await w.society('GUL', (s) => void (s.gate.phone = '9812300001'))
  other = await w.society('NEE', (s) => void (s.gate.phone = '9812300002'))
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  office = await w.hat(meera, 'admin', soc.id)
  await meera.api.me.switchTo({ membershipId: office })
  dev = await w.person('resident', other.id, { name: 'Dev', unitIds: [other.units[3]!.id] })
  await w.hat(dev, 'resident', soc.id, { unitIds: [soc.units[0]!.id], relation: 'family' })
  w.later(1000)
})

const ask = async (over: Partial<Parameters<typeof guard.api.gate.askFlat>[0]> = {}) => (await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit', ...over }))[0]!
const rings = async (who: Person) => (await who.api.gate.ringing()).map((v) => v.name)
const byLink = (who: Person) => w.db.update(schema.sessions).set({ viaLink: true }).where(eq(schema.sessions.userId, who.userId))

describe('the bell at the gate', () => {
  it('finds somebody at work, and their answer counts from there', async () => {
    const v = await ask()
    expect(await meera.api.gate.ringing()).toMatchObject([{ id: v.id, unit: 'A-101', societyId: soc.id, society: 'GUL Greens', gatePhone: '9812300001' }])
    await meera.api.gate.seen({ visitId: v.id })
    expect((await guard.api.gate.board()).waiting[0]).toMatchObject({ seenBy: 'Meera' })
    expect(await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })).toMatchObject({ status: 'approved', decidedBy: 'Meera', decidedVia: 'app' })
    // Her app stays where it was, and what else a resident may do is still for that role.
    expect((await meera.api.me.get()).active!.role).toBe('admin')
    expect(await message(meera.api.gate.flag({ visitId: v.id }))).toBe('Your role does not allow this.')
    // The office itself answers for nobody: this is another flat, and she does not live there.
    const next = await ask({ unitIds: [soc.units[1]!.id] })
    expect(await message(meera.api.gate.decide({ visitId: next.id, answer: 'approve' }))).toBe('We could not find that flat.')
    const boss = await w.person('admin', soc.id)
    expect(await boss.api.gate.ringing()).toEqual([])
    expect(await message(boss.api.gate.decide({ visitId: next.id, answer: 'approve' }))).toBe('Your role does not allow this.')
  })

  it('finds somebody with two homes in either of them, and says which one it is', async () => {
    const theirGuard = await w.person('guard', other.id)
    const here = await ask()
    w.later(1000)
    const [there] = await theirGuard.api.gate.askFlat({ unitIds: [other.units[3]!.id], kind: 'guest', name: 'Priya' })
    const heard = [['Rohit', 'GUL Greens', '9812300001'], ['Priya', 'NEE Greens', '9812300002']]
    expect((await dev.api.gate.ringing()).map((v) => [v.name, v.society, v.gatePhone])).toEqual(heard)
    expect((await dev.api.gate.decide({ visitId: here.id, answer: 'deny' })).status).toBe('denied')
    await dev.api.me.switchTo({ membershipId: (await dev.api.me.get()).hats.find((h) => h.societyId === soc.id)!.id })
    expect((await dev.api.gate.decide({ visitId: there!.id, answer: 'approve' })).status).toBe('approved')
  })

  it('finds them under another builder as well', async () => {
    const rival = newId('org')
    await w.db.insert(schema.orgs).values({ id: rival, name: 'Rival Homes' })
    const theirs = await w.society('RIV', undefined, rival)
    await w.hat(dev, 'resident', theirs.id, { unitIds: [theirs.units[0]!.id], orgId: rival })
    const gate = await w.person('guard', theirs.id, { orgId: rival })
    const [v] = await gate.api.gate.askFlat({ unitIds: [theirs.units[0]!.id], kind: 'guest', name: 'Priya' })
    expect(await dev.api.gate.ringing()).toMatchObject([{ id: v!.id, society: 'RIV Greens' }])
    expect((await dev.api.gate.decide({ visitId: v!.id, answer: 'approve' })).status).toBe('approved')
  })

  it('leaves out whoever does not live there, and what rang before they did', async () => {
    await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.userId, meera.userId))
    const v = await ask()
    expect(await rings(meera)).toEqual([])
    expect(await message(meera.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('We could not find that flat.')
    w.later(1000)
    const tenant = await w.person('technician', other.id, { name: 'Kavya' })
    await w.hat(tenant, 'resident', soc.id, { unitIds: [soc.units[0]!.id], relation: 'tenant' })
    expect(await rings(tenant)).toEqual([])
    expect(await message(tenant.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('We could not find that visit.')
  })

  it('asks a child nowhere it is a child, and a grown-up where they are one', async () => {
    await w.db.update(schema.residents).set({ child: true }).where(eq(schema.residents.unitId, soc.units[0]!.id))
    const v = await ask()
    const [there] = await (await w.person('guard', other.id)).api.gate.askFlat({ unitIds: [other.units[3]!.id], kind: 'guest', name: 'Priya' })
    expect(await rings(dev)).toEqual(['Priya'])
    for (const act of [() => dev.api.gate.decide({ visitId: v.id, answer: 'approve' }), () => dev.api.gate.seen({ visitId: v.id })]) expect(await message(act())).toBe('A grown-up in the flat has to do this.')
    expect((await dev.api.gate.decide({ visitId: there!.id, answer: 'approve' })).status).toBe('approved')
  })

  it('neither rings nor counts a phone that came in with a joining link for something else', async () => {
    const told: string[] = []
    w.platform.sendPush = async (to, m) => {
      told.push(`${to.endpoint.split('/').pop()}: ${m.title}`)
      return 'sent'
    }
    for (const [who, name] of [[meera, 'meera'], [dev, 'dev']] as const) await who.api.me.subscribePush({ endpoint: `https://push.example/${name}`, p256dh: 'k', auth: 'a' })
    const reach = async () => (await guard.api.gate.flats())[0]!.flats[0]!.reach
    await byLink(meera)
    expect(await reach()).toBe(true)
    await ask()
    // Dev's sign-in opens everything he is, and hers only the office.
    await expect.poll(() => told).toEqual(['dev: Rohit is at the gate'])
    await byLink(dev)
    expect(await reach()).toBe(false)
    await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, courier: 'Blue Dart' })
    const titles = async (who: Person) => (await who.api.me.notifications({})).items.map((n) => n.title)
    expect([await titles(meera), await titles(dev), (await meera.api.me.get()).unread]).toEqual([[], [], 0])
    // What is for the office she came in for reaches her, and so does every call for help.
    const neighbour = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
    await neighbour.api.care.raiseSos({ kind: 'medical' })
    await expect.poll(() => told.filter((x) => x.includes('SOS'))).toEqual(['meera: SOS: Medical help at A-102'])
    // Once she signs in with her own number, the parcel is there.
    await w.db.update(schema.sessions).set({ viaLink: false }).where(eq(schema.sessions.userId, meera.userId))
    expect(await titles(meera)).toEqual(['SOS: Medical help at A-102', 'Blue Dart parcel at the gate'])
  })

  it('does not open other roles to somebody who came with a joining link', async () => {
    const v = await ask()
    await byLink(meera)
    await byLink(dev)
    expect([await rings(meera), await rings(dev)]).toEqual([[], []])
    expect(await message(meera.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('Your role does not allow this.')
    expect(await message(dev.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('We could not find that visit.')
    // On the role the link was for it rings as for anybody.
    w.later(1000)
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [soc.units[0]!.id] })
    await byLink(kavya)
    w.later(1000)
    await ask({ name: 'Priya' })
    expect(await rings(kavya)).toEqual(['Priya'])
  })

  it('has nobody at the gate for whoever has no home, or none yet', async () => {
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    expect(await newcomer.api.gate.ringing()).toEqual([])
    expect(await (await w.person('hq', null)).api.gate.ringing()).toEqual([])
    expect(await message((await w.as(null)).gate.ringing())).toBe('Please sign in again.')
    // Who waits for a flat here and has one elsewhere hears that one.
    await w.hat(newcomer, 'resident', other.id, { unitIds: [other.units[0]!.id] })
    await ask()
    await (await w.person('guard', other.id)).api.gate.askFlat({ unitIds: [other.units[0]!.id], kind: 'guest', name: 'Priya' })
    expect(await rings(newcomer)).toEqual(['Priya'])
  })

  it('shows the face of who is ringing, and only to the people of the flat', async () => {
    const photoId = await upload(w, soc.id, guard, 'visitor')
    await ask({ photoId })
    const app = createApp(w.services)
    const open = async (who: Person) => (await app.request(`/api/files/${photoId}`, { headers: { authorization: `Bearer ${who.token}` } })).status
    const stranger = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    expect([await open(dev), await open(stranger)]).toEqual([200, 404])
    await byLink(dev)
    expect(await open(dev)).toBe(404)
  })

  it('is heard on the line of an app that is on something else, and on nobody else’s', async () => {
    const app = createApp(w.services)
    const stranger = await w.person('resident', other.id, { unitIds: [other.units[0]!.id] })
    const heard = new Map<Person, string[]>()
    const closing: (() => Promise<void>)[] = []
    for (const who of [meera, dev, stranger]) {
      const res = await app.request('http://test/api/live', { headers: { authorization: `Bearer ${who.token}` } })
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
      heard.set(who, [])
      closing.push(() => reader.cancel())
      void (async () => {
        for (let next = await reader.read(); !next.done; next = await reader.read())
          for (const block of next.value.split('\n\n')) if (block.startsWith('data: ')) heard.get(who)!.push((JSON.parse(block.slice(6)) as LiveEvent).type)
      })()
    }
    const v = await ask()
    await dev.api.gate.decide({ visitId: v.id, answer: 'approve' })
    await expect.poll(() => [meera, dev].map((p) => heard.get(p)!.filter((t) => t.startsWith('ring')))).toEqual([['ring', 'ring_end'], ['ring', 'ring_end']])
    expect(heard.get(stranger)).toEqual([])
    for (const close of closing) await close()
  })

  it('goes on for the society it is in, whatever that has set up', async () => {
    await w.db.update(schema.societies).set({ settings: { ...defaultSettings(), gate: { ...defaultSettings().gate, ringSeconds: 30, phone: '' } } }).where(eq(schema.societies.id, soc.id))
    const v = await ask()
    w.later(31_000)
    expect(await dev.api.gate.ringing()).toMatchObject([{ id: v.id, status: 'no_reply', gatePhone: '' }])
    w.later(HOUR)
    expect(await dev.api.gate.ringing()).toEqual([])
  })
})
