import { eq } from 'drizzle-orm'
import superjson from 'superjson'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '../app'
import { schema } from '../db/client'
import { World } from '../test/harness'

const { charges, taps, users } = schema

describe('one tap, one change', () => {
  let w: World
  let soc: Awaited<ReturnType<World['society']>>
  let app: ReturnType<typeof createApp>
  beforeEach(async () => {
    w = await World.create()
    soc = await w.society()
    app = createApp(w.services)
  })

  const send = async (token: string, path: string, input: unknown, tap?: string) => {
    const res = await app.request(`http://test/api/trpc/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(tap ? { 'x-tap': tap } : {}) }, body: JSON.stringify(superjson.serialize(input)) })
    const body = (await res.json()) as { result?: { data: never }; error?: { json: { message: string; data: { code: string } } } }
    return { status: res.status, out: body.result ? superjson.deserialize<Record<string, unknown>>(body.result.data) : null, no: body.error?.json ?? null }
  }
  const charge = () => ({ unitId: soc.units[0]!.id, label: 'A new gate card', amountPaise: 250_00 })
  const made = async () => (await w.db.select().from(charges).where(eq(charges.societyId, soc.id))).length
  const kept = async () => (await w.db.select().from(taps)).length
  const TAP = 'a_tap_on_a_bad_line_1'

  it('puts a charge on a flat once when the same tap comes again, and gives the first answer again', async () => {
    const { token } = await w.person('accountant', soc.id)
    const first = await send(token, 'billing.addCharge', charge(), TAP)
    expect(first.status).toBe(200)
    const again = await send(token, 'billing.addCharge', charge(), TAP)
    expect(again).toEqual(first)
    expect(await made()).toBe(1)
    // A second card for the same flat is another tap.
    expect((await send(token, 'billing.addCharge', charge(), 'another_tap_altogether')).status).toBe(200)
    expect(await made()).toBe(2)
  })

  it('also when both are on their way at once', async () => {
    const { token } = await w.person('accountant', soc.id)
    const both = await Promise.all([1, 2, 3].map(() => send(token, 'billing.addCharge', charge(), TAP)))
    expect(both[1]).toEqual(both[0])
    expect(both[2]).toEqual(both[0])
    expect(await made()).toBe(1)
  })

  it('leaves nothing behind when it was refused, so that it can be tried again', async () => {
    const { token } = await w.person('accountant', soc.id)
    const before = await kept()
    const wrong = await send(token, 'billing.addCharge', { ...charge(), amountPaise: -1 }, TAP)
    expect(wrong.status).toBe(400)
    expect(await kept()).toBe(before)
    expect((await send(token, 'billing.addCharge', charge(), TAP)).status).toBe(200)
    expect(await made()).toBe(1)
  })

  it('is for one person in one role: nobody else gets the answer, and nobody who has lost the role', async () => {
    const a = await w.person('accountant', soc.id)
    const b = await w.person('accountant', soc.id)
    await send(a.token, 'billing.addCharge', charge(), TAP)
    await send(b.token, 'billing.addCharge', charge(), TAP)
    expect(await made()).toBe(2)
    await w.db.update(schema.memberships).set({ status: 'suspended' }).where(eq(schema.memberships.id, a.membershipId))
    expect((await send(a.token, 'billing.addCharge', charge(), TAP)).status).toBe(403)
  })

  it('keeps the answer in a form that nobody can read who does not have the tap', async () => {
    const { token } = await w.person('admin', soc.id)
    await w.db.delete(taps)
    const came = await send(token, 'team.invite', { name: 'Asha Rawat', phone: '9876500017', role: 'guard', title: 'Guard', shift: 'A' }, TAP)
    expect(came.status).toBe(200)
    const secret = String(came.out!.token)
    expect(secret.length).toBeGreaterThan(20)
    const [row] = await w.db.select().from(taps)
    const onRecord = `${row!.key} ${new TextDecoder('latin1').decode(row!.answer!)}`
    expect(onRecord).not.toContain(secret)
    expect(onRecord).not.toContain(TAP)
    expect((await send(token, 'team.invite', { name: 'Asha Rawat', phone: '9876500017', role: 'guard', title: 'Guard', shift: 'A' }, TAP)).out!.token).toBe(secret)
    expect(await w.db.select().from(users).where(eq(users.phone, '9876500017'))).toHaveLength(1)
  })

  it('does not undo what others have decided since', async () => {
    const boss = await w.person('supervisor', soc.id, { name: 'Anil' })
    const [ramesh, harish] = [await w.person('technician', soc.id, { skills: ['plumber'] }), await w.person('technician', soc.id, { name: 'Harish', skills: ['plumber'] })]
    await boss.api.assets.savePlan({ title: 'Borewell', everyDays: 7, skill: 'plumber', nextOn: '2026-12-30', assigneeId: ramesh.userId, checklist: [{ id: 'a', label: 'Runs', kind: 'tick' }] })
    const [work] = (await ramesh.api.assets.myWork()).items
    // His phone keeps it, because the answer never came, and sends it again when he is back upstairs.
    const back = { workId: work!.id, reason: 'The door is locked' }
    expect((await send(ramesh.token, 'assets.handBack', back, TAP)).status).toBe(200)
    await boss.api.assets.putBack({ workId: work!.id, assigneeId: harish.userId })
    expect((await send(ramesh.token, 'assets.handBack', back, TAP)).status).toBe(200)
    expect(await boss.api.assets.workOrder({ workId: work!.id })).toMatchObject({ assignee: 'Harish', back: null })
    expect((await boss.api.me.notifications({})).items.filter((n) => n.kind === 'upkeep_back')).toHaveLength(1)
  })

  it('asks people to look when the server was stopped halfway', async () => {
    const { token } = await w.person('accountant', soc.id)
    await send(token, 'billing.addCharge', charge(), TAP)
    await w.db.update(taps).set({ answer: null })
    const again = await send(token, 'billing.addCharge', charge(), TAP)
    expect(again.no).toMatchObject({ message: expect.stringContaining('Look whether it is there'), data: { code: 'PRECONDITION_FAILED' } })
    expect(await made()).toBe(1)
  }, 20_000)

  it('never leaves a call for help waiting: that one is sent again, and stays one alert', async () => {
    const other = await w.society('NEE')
    const meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
    await w.person('guard', soc.id)
    const first = await send(meera.token, 'care.raiseSos', { kind: 'medical' }, TAP)
    expect(first.out).toMatchObject({ told: 1 })
    // The server was stopped after it was on record, and before it could say so. Nobody can be told to go and look.
    await w.db.update(taps).set({ answer: null })
    const again = await send(meera.token, 'care.raiseSos', { kind: 'medical' }, TAP)
    expect(again.out).toMatchObject({ id: first.out!.id, told: 1 })
    // And it stays that one press when the app has been put on another role in between.
    const elsewhere = await w.hat(meera, 'guard', other.id)
    await meera.api.me.switchTo({ membershipId: elsewhere })
    expect((await send(meera.token, 'care.raiseSos', { kind: 'medical' }, TAP)).out).toMatchObject({ id: first.out!.id })
    expect(await w.db.select().from(schema.sosAlerts).where(eq(schema.sosAlerts.userId, meera.userId))).toHaveLength(1)
  }, 20_000)

  it('does not stand in the way of a page that gives no number', async () => {
    const { token } = await w.person('accountant', soc.id)
    const before = await kept()
    expect((await send(token, 'billing.addCharge', charge())).status).toBe(200)
    expect((await send(token, 'billing.addCharge', charge())).status).toBe(200)
    expect(await made()).toBe(2)
    expect(await kept()).toBe(before)
  })
})
