import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'
import { DAY, HOUR, istDay, MINUTE } from '@shared/time'
import { schema } from '../db/client'
import { message, World } from '../test/harness'
import { allJobs } from '../jobs'

let w: World
let soc: Awaited<ReturnType<World['society']>>
let guard: Awaited<ReturnType<World['person']>>
let meera: Awaited<ReturnType<World['person']>>
let arun: Awaited<ReturnType<World['person']>>

beforeEach(async () => {
  w = await World.create()
  soc = await w.society()
  guard = await w.person('guard', soc.id, { name: 'Suresh' })
  meera = await w.person('resident', soc.id, { name: 'Meera', unitIds: [soc.units[0]!.id] })
  arun = await w.person('resident', soc.id, { name: 'Arun', unitIds: [soc.units[1]!.id] })
  w.events.length = 0
})

const ask = async (over: Partial<Parameters<typeof guard.api.gate.askFlat>[0]> = {}) => (await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit', ...over }))[0]!

describe('asking a flat', () => {
  it('rings only the flat, and everyone in it', async () => {
    await meera.api.me.subscribePush({ endpoint: 'https://push.example/meera', p256dh: 'k', auth: 'a' })
    const v = await ask()
    expect(v.status).toBe('waiting')
    expect(await meera.api.gate.ringing()).toHaveLength(1)
    expect(await arun.api.gate.ringing()).toHaveLength(0)
    expect(w.events.find((e) => e.type === 'ring')?.to?.unitIds).toEqual([soc.units[0]!.id])
    await new Promise((r) => setTimeout(r, 10))
    expect(w.pushes).toEqual([{ endpoint: 'https://push.example/meera', title: 'Rohit is at the gate', urgent: true }])
  })

  it('goes from asked to seen to allowed to inside to left', async () => {
    const v = await ask()
    await meera.api.gate.seen({ visitId: v.id })
    expect((await guard.api.gate.board()).waiting[0]).toMatchObject({ seenBy: 'Meera', status: 'waiting' })
    const yes = await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })
    expect(yes).toMatchObject({ status: 'approved', decidedBy: 'Meera', decidedVia: 'app' })
    expect((await guard.api.gate.letIn({ visitId: v.id })).status).toBe('inside')
    w.later(40 * MINUTE)
    expect((await guard.api.gate.board()).inside).toHaveLength(1)
    expect((await guard.api.gate.checkOut({ visitId: v.id })).status).toBe('left')
    expect((await meera.api.gate.history({})).items[0]).toMatchObject({ status: 'left', guard: 'Suresh' })
  })

  it('takes the first answer and tells the second person who gave it', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const v = await ask()
    await dev.api.gate.decide({ visitId: v.id, answer: 'deny' })
    expect(await message(meera.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('Dev has already answered this.')
    // At the gate it is the "no" that matters, whatever the guard was about to do.
    for (const late of [() => guard.api.gate.letIn({ visitId: v.id }), () => guard.api.gate.recordCall({ visitId: v.id, answer: 'approve' }), () => guard.api.gate.override({ visitId: v.id, reason: 'Known rider' })]) expect(await message(late())).toBe('The flat has said no.')
  })

  it('takes the same answer of the same person twice, and never brings it back over what somebody else has said since', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const says = (visitId: string, answer: 'approve' | 'deny' | 'leave_at_gate', who = dev) => who.api.gate.decide({ visitId, answer })
    // His answer arrives and the word of it does not, so he taps once more. In the meantime the visitor may be inside already.
    const a = await ask()
    await says(a.id, 'approve')
    w.later(5000)
    expect(await says(a.id, 'approve')).toMatchObject({ status: 'approved', decidedBy: 'Dev', decidedAt: new Date(w.clock.getTime() - 5000) })
    await guard.api.gate.letIn({ visitId: a.id })
    expect((await says(a.id, 'approve')).status).toBe('inside')
    expect(await message(says(a.id, 'deny'))).toBe('They are already through the gate.')
    expect(await message(says(a.id, 'approve', meera))).toBe('They are already through the gate.')
    // Meera has taken it back before he taps again.
    const b = await ask()
    await says(b.id, 'approve')
    await says(b.id, 'deny', meera)
    expect(await message(says(b.id, 'approve'))).toBe('Meera has already answered this.')
    expect((await says(b.id, 'deny', meera)).status).toBe('denied')
    const c = await ask({ kind: 'delivery', name: '', company: 'Amazon' })
    await says(c.id, 'leave_at_gate')
    expect((await says(c.id, 'leave_at_gate')).status).toBe('leave_at_gate')
    // What the guard or a rule of the flat has decided was no answer of his.
    const d = await ask()
    await guard.api.gate.recordCall({ visitId: d.id, answer: 'approve' })
    expect(await message(says(d.id, 'approve'))).toBe('This visit has already moved on.')
  })

  it('tells the guard a no however late it comes, and says when nobody is there to be let in any more', async () => {
    const seen = async () => (await guard.api.gate.board()).waiting.map((v) => [v.id, v.status])
    // He was told to let her in, and she has not come through yet.
    const yes = await ask({ name: 'Priya' })
    await meera.api.gate.decide({ visitId: yes.id, answer: 'approve' })
    const open = await ask()
    w.later(7 * HOUR)
    expect(await seen()).toEqual([])
    expect((await meera.api.gate.decide({ visitId: yes.id, answer: 'deny' })).status).toBe('denied')
    expect(await seen()).toEqual([[yes.id, 'denied']])
    // The question still lay on a phone, with its buttons.
    const late = await ask({ kind: 'delivery', name: '', company: 'Amazon' })
    for (const again of [open, yes]) expect(await message(meera.api.gate.decide({ visitId: again.id, answer: 'approve' }))).toBe('Nobody is waiting for you at the gate now.')
    w.later(7 * HOUR)
    // Nobody has been told to let him in either, so a no has nothing to put right. It would fill the screen of the morning's guard with somebody who left last night.
    for (const answer of ['approve', 'leave_at_gate', 'deny'] as const) expect(await message(meera.api.gate.decide({ visitId: late.id, answer }))).toBe('Nobody is waiting for you at the gate now.')
    expect(await seen()).toEqual([])
    // Whoever is inside by then is inside.
    const inside = await ask()
    await meera.api.gate.decide({ visitId: inside.id, answer: 'approve' })
    await guard.api.gate.letIn({ visitId: inside.id })
    w.later(7 * HOUR)
    expect(await message(meera.api.gate.decide({ visitId: inside.id, answer: 'deny' }))).toBe('They are already through the gate.')
  })

  it('counts from the last ring for somebody who has come back', async () => {
    const v = await ask()
    w.later(5 * HOUR + 50 * MINUTE)
    await guard.api.gate.ringAgain({ visitId: v.id })
    w.later(15 * MINUTE)
    expect((await guard.api.gate.board()).waiting.map((x) => x.id)).toEqual([v.id])
    expect((await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })).status).toBe('approved')
  })

  it('settles a race: one of two simultaneous answers wins', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const v = await ask()
    const results = await Promise.allSettled([meera.api.gate.decide({ visitId: v.id, answer: 'approve' }), dev.api.gate.decide({ visitId: v.id, answer: 'approve' })])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
    // The same person on the alert and in the app at once is one answer, and is not told that somebody has been quicker.
    for (let i = 0; i < 5; i++) {
      const again = await ask()
      const both = await Promise.all([1, 2].map(() => meera.api.gate.decide({ visitId: again.id, answer: 'deny' })))
      expect(both.map((x) => [x.status, x.decidedBy])).toEqual([['denied', 'Meera'], ['denied', 'Meera']])
    }
  })

  it('stops ringing after a minute, still takes a late answer, and can ring again', async () => {
    const v = await ask()
    w.later(61_000)
    expect((await guard.api.gate.board()).waiting[0]!.status).toBe('no_reply')
    expect((await guard.api.gate.ringAgain({ visitId: v.id })).rings).toBe(2)
    w.later(61_000)
    expect((await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })).status).toBe('approved')
  })

  it('never rings over a no, however close the two come together', async () => {
    const v = await ask()
    w.later(61_000)
    // The guard's finger is on "Ring again" as the flat says no.
    await meera.api.gate.decide({ visitId: v.id, answer: 'deny' })
    for (const rings of [undefined, 1]) expect(await message(guard.api.gate.ringAgain({ visitId: v.id, rings }))).toBe('The flat has said no.')
    expect((await guard.api.gate.board()).waiting[0]).toMatchObject({ status: 'denied', decidedBy: 'Meera', rings: 1 })
    // Both at the same moment: whichever comes first, the answer stands.
    for (const answer of ['deny', 'approve'] as const) {
      const again = await ask()
      w.later(61_000)
      const [, said] = await Promise.allSettled([guard.api.gate.ringAgain({ visitId: again.id, rings: 1 }), meera.api.gate.decide({ visitId: again.id, answer })])
      expect(said.status).toBe('fulfilled')
      expect((await guard.api.gate.board()).waiting.find((x) => x.id === again.id)).toMatchObject({ status: answer === 'deny' ? 'denied' : 'approved', decidedBy: 'Meera' })
    }
  })

  it('rings once more for two guards who ask at the same moment, or for a tap that is sent twice', async () => {
    const balram = await w.person('guard', soc.id, { name: 'Balram' })
    const v = await ask()
    w.later(61_000)
    w.events.length = 0
    const together = (visitId: string) => Promise.all([guard, balram].map((g) => g.api.gate.ringAgain({ visitId, rings: 1 })))
    expect((await together(v.id)).map((x) => [x.status, x.rings])).toEqual([['waiting', 2], ['waiting', 2]])
    expect(await guard.api.gate.ringAgain({ visitId: v.id, rings: 1 })).toMatchObject({ status: 'waiting', rings: 2 })
    expect(w.events.filter((e) => e.type === 'ring').length).toBeGreaterThan(0)
    // A page from before this was known says nothing about the card, and hears that it rings already.
    expect(await message(guard.api.gate.ringAgain({ visitId: v.id }))).toBe('This visit has already moved on.')
    for (const rings of [2, 3, 4]) {
      w.later(61_000)
      expect((await guard.api.gate.ringAgain({ visitId: v.id, rings })).rings).toBe(rings + 1)
    }
    w.later(61_000)
    expect(await message(guard.api.gate.ringAgain({ visitId: v.id, rings: 5 }))).toContain('has been rung five times')
    // Neither is ever told that it is too late, at whatever point the other one gets in between.
    for (let i = 0; i < 12; i++) {
      const next = await ask()
      w.later(61_000)
      expect((await together(next.id)).map((x) => x.rings)).toEqual([2, 2])
    }
  })

  it('lets a no win against a yes of the same moment', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    for (let i = 0; i < 5; i++) {
      const v = await ask()
      await Promise.allSettled([meera.api.gate.decide({ visitId: v.id, answer: 'approve' }), dev.api.gate.decide({ visitId: v.id, answer: 'deny' })])
      expect((await guard.api.gate.board()).waiting.find((x) => x.id === v.id)).toMatchObject({ status: 'denied', decidedBy: 'Dev' })
    }
  })

  it('needs a reason to let someone in without an answer, and records it', async () => {
    const v = await ask()
    w.later(61_000)
    expect(await message(guard.api.gate.override({ visitId: v.id, reason: ' ' }))).toContain('Enter the reason')
    await guard.api.gate.override({ visitId: v.id, reason: 'Known relative, phone switched off' })
    const admin = await w.person('admin', soc.id)
    expect((await admin.api.gate.log({ only: 'overrides' })).items[0]).toMatchObject({ overrideReason: 'Known relative, phone switched off', decidedBy: 'Suresh' })
  })

  it('takes somebody a guard decides for straight through, tells the flat, and lets no late answer rewrite it', async () => {
    const arrives = { ...(await ask({ kind: 'child_exit', name: 'Aarav' })), says: 'Aarav was let out without your answer' }
    const comes = { ...(await ask()), says: 'Rohit was let in without your answer' }
    w.later(61_000)
    const balram = await w.person('guard', soc.id, { name: 'Balram' })
    for (const v of [arrives, comes]) {
      expect(await balram.api.gate.override({ visitId: v.id, reason: 'Known to me' })).toMatchObject({ status: 'inside', enteredAt: w.clock, decidedBy: 'Balram', decidedVia: 'override', guard: 'Balram' })
      expect(await meera.api.me.notifications({}).then((n) => n.items.find((i) => i.link.endsWith(v.id)))).toMatchObject({ title: v.says, body: 'Nobody at A-101 answered, so Balram decided at the gate. The reason is in the app.' })
      for (const answer of ['approve', 'deny'] as const) expect(await message(meera.api.gate.decide({ visitId: v.id, answer }))).toBe('They are already through the gate.')
      expect(await message(guard.api.gate.letIn({ visitId: v.id }))).toBe('They are already through the gate.')
    }
    expect((await guard.api.gate.board()).waiting).toEqual([])
    expect((await guard.api.gate.board()).inside.map((v) => v.name)).toEqual(['Aarav', 'Rohit'])
    expect((await meera.api.gate.history({})).items.map((v) => [v.name, v.status, v.overrideReason])).toEqual(expect.arrayContaining([['Aarav', 'inside', 'Known to me'], ['Rohit', 'inside', 'Known to me']]))
    // Of no concern to the neighbours.
    expect((await arun.api.me.notifications({})).items).toEqual([])
  })

  it('keeps an old decision of a guard on the list even where the flat said no afterwards', async () => {
    const v = await ask()
    await meera.api.gate.decide({ visitId: v.id, answer: 'deny' })
    await w.db.update(schema.visits).set({ overrideReason: 'Known rider' }).where(eq(schema.visits.id, v.id))
    await ask({ name: 'Priya' })
    const boss = await w.person('supervisor', soc.id)
    expect((await boss.api.gate.log({ only: 'overrides' })).items.map((x) => [x.name, x.status])).toEqual([['Rohit', 'denied']])
  })

  it('takes a no after a yes, as long as they are not through', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const v = await ask()
    await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })
    expect(await dev.api.gate.decide({ visitId: v.id, answer: 'deny' })).toMatchObject({ status: 'denied', decidedBy: 'Dev' })
    expect((await guard.api.gate.board()).waiting).toMatchObject([{ id: v.id, status: 'denied', decidedBy: 'Dev' }])
    expect(await message(guard.api.gate.letIn({ visitId: v.id }))).toBe('The flat has said no.')
    const other = await ask()
    await meera.api.gate.decide({ visitId: other.id, answer: 'approve' })
    await guard.api.gate.letIn({ visitId: other.id })
    expect(await message(dev.api.gate.decide({ visitId: other.id, answer: 'deny' }))).toBe('They are already through the gate.')
  })

  it('tells whoever said yes that somebody else has taken it back, and nobody who did so themselves', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id], relation: 'family' })
    const heard = async (who: typeof meera) => (await who.api.me.notifications({})).items.map((n) => [n.title, n.body])
    const yesThen = async (over: Parameters<typeof ask>[0], no: (visitId: string) => Promise<unknown>) => {
      const v = await ask(over)
      await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })
      w.later(MINUTE)
      await no(v.id)
    }
    await yesThen({}, (visitId) => meera.api.gate.decide({ visitId, answer: 'deny' }))
    expect(await heard(meera)).toEqual([])
    await yesThen({}, (visitId) => dev.api.gate.decide({ visitId, answer: 'deny' }))
    await yesThen({ kind: 'child_exit', name: 'Aarav' }, (visitId) => guard.api.gate.recordCall({ visitId, answer: 'deny' }))
    expect(await heard(meera)).toEqual([
      ['A-101 said no to Aarav after your yes', 'The guard was told on the phone not to let them out.'],
      ['Dev said no to Rohit after your yes', 'The guard was told not to let them in.'],
    ])
    expect(await heard(dev)).toEqual([])
    // On the phone the guard hears a voice, not a name. The one who had said yes is not the one who says no now.
    expect((await guard.api.gate.board()).waiting.find((v) => v.name === 'Aarav')).toMatchObject({ status: 'denied', decidedVia: 'call', decidedBy: null })
  })

  it('does not count a child who went out among those who are inside', async () => {
    const admin = await w.person('admin', soc.id)
    const inside = async () => (await admin.api.gate.log({ only: 'inside' })).items.map((v) => v.name)
    for (const over of [{ kind: 'child_exit', name: 'Tara' }, { kind: 'guest', name: 'Rohit' }] as const) {
      const v = await ask(over)
      await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })
      await guard.api.gate.letIn({ visitId: v.id })
    }
    expect(await inside()).toEqual(['Rohit'])
    // The gate still has to see them come back.
    const tara = (await guard.api.gate.board()).inside.find((v) => v.kind === 'child_exit')!
    expect((await guard.api.gate.checkOut({ visitId: tara.id })).status).toBe('left')
  })

  it('keeps deliveries at the gate only for deliveries', async () => {
    const v = await ask()
    expect(await message(meera.api.gate.decide({ visitId: v.id, answer: 'leave_at_gate' }))).toBe('Only deliveries can be left at the gate.')
    const d = await ask({ kind: 'delivery', name: '', company: 'Amazon' })
    expect(d.name).toBe('Amazon')
    expect((await meera.api.gate.decide({ visitId: d.id, answer: 'leave_at_gate' })).dropAt).toBe('gate')
  })

  it('follows a standing rule without ringing', async () => {
    await meera.api.gate.setRules({ unitId: soc.units[0]!.id, delivery: 'allow', cab: 'ask', homePhone: '', callFirst: false })
    expect((await ask({ kind: 'delivery', company: 'Zepto' })).status).toBe('approved')
    expect((await ask({ kind: 'guest' })).status).toBe('waiting')
  })

  it('flags a visitor who overstays', async () => {
    const v = await ask({ kind: 'delivery', company: 'Swiggy' })
    await meera.api.gate.decide({ visitId: v.id, answer: 'approve' })
    await guard.api.gate.letIn({ visitId: v.id })
    expect((await guard.api.gate.board()).inside[0]!.overstay).toBe(false)
    w.later(31 * MINUTE)
    expect((await guard.api.gate.board()).inside[0]!.overstay).toBe(true)
  })
  it('lists what somebody should look at: let through without an answer, or not theirs, says the flat', async () => {
    const boss = await w.person('supervisor', soc.id)
    const names = async (only: 'overrides' | 'flagged' | 'unclear') => (await boss.api.gate.log({ only })).items.map((v) => v.name)
    const [unasked, refused, both, fine] = [await ask({ name: 'Unasked' }), await ask({ name: 'Refused' }), await ask({ name: 'Both' }), await ask({ name: 'Fine' })]
    for (const v of [unasked, both]) await guard.api.gate.override({ visitId: v!.id, reason: 'Known relative' })
    await meera.api.gate.decide({ visitId: refused!.id, answer: 'deny' })
    await meera.api.gate.decide({ visitId: fine!.id, answer: 'approve' })
    for (const v of [refused, both]) await meera.api.gate.flag({ visitId: v!.id, note: 'Not ours' })
    expect((await names('overrides')).sort()).toEqual(['Both', 'Unasked'])
    expect((await names('flagged')).sort()).toEqual(['Both', 'Refused'])
    expect((await names('unclear')).sort()).toEqual(['Both', 'Refused', 'Unasked'])
    // What a flat says of a visit is not for the one who stood at the gate.
    for (const only of ['flagged', 'unclear'] as const) expect(await message(guard.api.gate.log({ only }))).toBe('Your role does not allow this.')
  })
  it('keeps what both say when two at home report a visit, and forgets the visitor in either of them later', async () => {
    const dev = await w.person('resident', soc.id, { name: 'Dev', unitIds: [soc.units[0]!.id] })
    const boss = await w.person('supervisor', soc.id)
    const v = await ask({ kind: 'guest', name: 'Rohit Sharma' })
    await guard.api.gate.override({ visitId: v.id, reason: 'Known relative' })
    await meera.api.gate.flag({ visitId: v.id, note: 'Rohit Sharma is not known to us' })
    await dev.api.gate.flag({ visitId: v.id })
    expect((await boss.api.gate.log({ only: 'flagged' })).items[0]!.flagNote).toBe('Rohit Sharma is not known to us')
    await dev.api.gate.flag({ visitId: v.id, note: 'He asked for my father' })
    expect((await boss.api.gate.log({ only: 'flagged' })).items[0]!.flagNote).toBe('Rohit Sharma is not known to us / He asked for my father')
    w.later(181 * DAY)
    await allJobs.find((j) => j.name === 'privacy.purge')!.run(w.services)
    const kept = (await w.db.select({ text: schema.auditLog.summary }).from(schema.auditLog).where(eq(schema.auditLog.entityId, v.id))).map((x) => x.text)
    expect(kept.filter((text) => text.includes('was not theirs'))).toEqual(Array(3).fill('A-101 says the visit by a visitor was not theirs'))
    expect(kept.join()).not.toContain('Rohit')
  })
  it('speaks of a child as a child, also when a flat reports it and after the name has been forgotten', async () => {
    const v = await ask({ kind: 'child_exit', name: 'Aarav' })
    await guard.api.gate.override({ visitId: v.id, reason: 'Goes to school at this hour' })
    await meera.api.gate.flag({ visitId: v.id, note: 'Aarav is not known to us' })
    const said = async () => (await w.db.select({ text: schema.auditLog.summary }).from(schema.auditLog).where(eq(schema.auditLog.entityId, v.id))).map((x) => x.text).sort()
    expect(await said()).toEqual(['A-101 says the child Aarav was not theirs: Aarav is not known to us', 'Suresh let Aarav out of A-101 without an answer: Goes to school at this hour'])
    w.later(181 * DAY)
    for (let i = 0; i < 2; i++) await allJobs.find((j) => j.name === 'privacy.purge')!.run(w.services)
    expect(await said()).toEqual(['A-101 says the child was not theirs', 'Suresh let a child out of A-101 without an answer: Goes to school at this hour'])
    const boss = await w.person('supervisor', soc.id)
    const log = async (lang: 'en' | 'hi') => (await (await w.as(boss.token, undefined, lang)).gate.log({ only: 'flagged' })).items.map((x) => [x.name, x.flagNote])
    expect([await log('en'), await log('hi')]).toEqual([[['Child', '']], [['बच्चा', '']]])
  })
})

describe('the guard’s list', () => {
  const board = async () => (await guard.api.gate.board()).waiting

  it('keeps everybody who is still to be let in, however many have been sent away since', async () => {
    const kind = soc.units[1]!.id
    const first = await ask()
    await meera.api.gate.decide({ visitId: first.id, answer: 'approve' })
    for (let i = 0; i < 45; i++) {
      w.later(1000)
      const v = await ask({ unitIds: [kind], name: `Hawker ${i}` })
      await arun.api.gate.decide({ visitId: v.id, answer: 'deny' })
    }
    const list = await board()
    expect(list).toHaveLength(46)
    expect(list[0]).toMatchObject({ id: first.id, status: 'approved' })
    expect(list[1]!.name).toBe('Hawker 44')
  })

  it('says who let somebody in by id, because two guards may have one name', async () => {
    const double = await w.person('guard', soc.id, { name: 'Suresh' })
    await ask()
    await double.api.gate.askFlat({ unitIds: [soc.units[1]!.id], kind: 'guest', name: 'Priya' })
    expect((await board()).map((v) => [v.name, v.guard, v.guardId])).toEqual(expect.arrayContaining([['Rohit', 'Suresh', guard.userId], ['Priya', 'Suresh', double.userId]]))
  })

  it('names the other flats a rider may still go to when one of them has said no', async () => {
    const all = soc.units.map((u) => u.id)
    const round = { kind: 'delivery', name: 'Ravi', company: 'Zepto' } as const
    const visits = await guard.api.gate.askFlat({ unitIds: all, ...round })
    // Asked in one go, at one and the same instant. It is how they are known to belong together.
    expect(new Set(visits.map((v) => v.createdAt.getTime())).size).toBe(1)
    const of = (label: string) => visits.find((v) => v.unit === label)!.id
    const still = async (label: string) => (await board()).find((v) => v.unit === label)?.stillFor
    expect(await still('A-101')).toEqual([])
    await meera.api.gate.decide({ visitId: of('A-101'), answer: 'deny' })
    expect(await still('A-101')).toEqual(['A-102', 'A-201', 'A-202', 'A-301', 'A-302'])
    await arun.api.gate.decide({ visitId: of('A-102'), answer: 'approve' })
    await guard.api.gate.recordCall({ visitId: of('A-201'), answer: 'leave_at_gate' })
    w.later(61_000)
    await guard.api.gate.recordCall({ visitId: of('A-202'), answer: 'deny' })
    expect(await still('A-101')).toEqual(['A-102', 'A-201', 'A-301', 'A-302'])
    expect(await still('A-202')).toEqual(['A-102', 'A-201', 'A-301', 'A-302'])
    // Another guard opens for one of them. He is inside then, and on his way to the others.
    await (await w.person('guard', soc.id)).api.gate.letIn({ visitId: of('A-102') })
    await guard.api.gate.cancel({ visitId: of('A-301') })
    expect(await still('A-101')).toEqual(['A-102', 'A-201', 'A-302'])
    // The parcel is here, and he has left.
    await guard.api.gate.keepParcel({ unitId: soc.units[2]!.id, visitId: of('A-201'), courier: 'Zepto' })
    await guard.api.gate.checkOut({ visitId: of('A-102') })
    await guard.api.gate.recordCall({ visitId: of('A-302'), answer: 'deny' })
    expect(await still('A-101')).toEqual([])
  })

  it('takes another rider of the same company for another round', async () => {
    const [a, b] = soc.units
    const first = (await guard.api.gate.askFlat({ unitIds: [a!.id], kind: 'delivery', company: 'Zepto' }))[0]!
    w.later(1000)
    await guard.api.gate.askFlat({ unitIds: [b!.id], kind: 'delivery', company: 'Zepto' })
    await meera.api.gate.decide({ visitId: first.id, answer: 'deny' })
    expect((await board()).find((v) => v.id === first.id)!.stillFor).toEqual([])
  })

  it('lets a rider go who does not leave the parcel, until it is written down', async () => {
    const kept = async () => {
      const v = await ask({ kind: 'delivery', name: '', company: 'Amazon' })
      await meera.api.gate.decide({ visitId: v.id, answer: 'leave_at_gate' })
      return v
    }
    const gone = await kept()
    expect((await guard.api.gate.cancel({ visitId: gone.id })).status).toBe('cancelled')
    expect(await board()).toEqual([])
    const parcel = { unitId: soc.units[0]!.id, courier: 'Amazon' }
    expect(await message(guard.api.gate.keepParcel({ ...parcel, visitId: gone.id }))).toBe('This visit has already moved on.')
    const here = await kept()
    await guard.api.gate.keepParcel({ ...parcel, visitId: here.id })
    expect(await message(guard.api.gate.cancel({ visitId: here.id }))).toBe('This parcel has already been written down.')
    expect(await meera.api.gate.parcels({})).toHaveLength(1)
    // Both at the same moment, at two gates: it is one or the other.
    const torn = await kept()
    const results = await Promise.allSettled([guard.api.gate.keepParcel({ ...parcel, visitId: torn.id }), guard.api.gate.cancel({ visitId: torn.id })])
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  })
})

describe('passes', () => {
  it('needs a name for a guest, and calls anybody else by what they come for', async () => {
    const times = { unitId: soc.units[0]!.id, validFrom: w.clock, validTo: new Date(w.clock.getTime() + 4 * HOUR) }
    expect(await message(meera.api.gate.createPass({ ...times, kind: 'guest' }))).toContain('Enter who is coming')
    const { code } = await (await w.as(meera.token, undefined, 'hi')).gate.createPass({ ...times, kind: 'delivery' })
    const seen = async (lang: 'en' | 'hi') => {
      const found = await (await w.as(guard.token, undefined, lang)).gate.checkCode({ code })
      return found.type === 'pass' && found.pass.name
    }
    expect([await seen('en'), await seen('hi')]).toEqual(['Delivery', 'डिलीवरी'])
  })
  const pass = (over = {}) => meera.api.gate.createPass({ unitId: soc.units[0]!.id, kind: 'guest', name: 'Priya', validFrom: new Date(w.clock), validTo: new Date(w.clock.getTime() + 6 * HOUR), ...over })

  it('opens the gate once, then never again', async () => {
    const { code } = await pass()
    const found = await guard.api.gate.checkCode({ code })
    if (found.type !== 'pass') throw new Error('expected a pass')
    expect(found).toMatchObject({ problem: null, pass: { name: 'Priya', unit: 'A-101', host: 'Meera' } })
    expect((await guard.api.gate.admitPass({ passId: found.pass.id })).status).toBe('inside')
    expect((await guard.api.gate.checkCode({ code })).problem).toBe('This pass has already been used.')
    expect(await message(guard.api.gate.admitPass({ passId: found.pass.id }))).toBe('This pass can no longer be used.')
  })
  it('admits a party up to its size, even when guards tap at the same moment', async () => {
    const { id } = await pass({ kind: 'party', name: 'Birthday', maxUses: 3 })
    const tries = await Promise.allSettled(Array.from({ length: 6 }, () => guard.api.gate.admitPass({ passId: id })))
    expect(tries.filter((t) => t.status === 'fulfilled')).toHaveLength(3)
  })
  it('counts the heads of a party, and not the cars they came in', async () => {
    const { code } = await pass({ kind: 'party', name: 'Birthday', maxUses: 10 })
    const found = async () => {
      const x = await guard.api.gate.checkCode({ code })
      if (x.type !== 'pass') throw new Error('expected a pass')
      return x.pass
    }
    expect(await found()).toMatchObject({ uses: 0, came: 0 })
    await guard.api.gate.admitPass({ passId: (await found()).id, people: 4 })
    await guard.api.gate.admitPass({ passId: (await found()).id, people: 3 })
    expect(await found()).toMatchObject({ uses: 7, came: 7, maxUses: 10 })
    expect((await guard.api.gate.board()).expected[0]).toMatchObject({ uses: 7, came: 7 })
    // The last car comes in, and then the party is complete.
    await guard.api.gate.admitPass({ passId: (await found()).id, people: 4 })
    expect((await guard.api.gate.checkCode({ code })).problem).toBe('All 10 have come. Ring the flat for anybody else.')
    expect((await guard.api.gate.board()).expected).toEqual([])
    expect(await message(guard.api.gate.admitPass({ passId: (await found()).id }))).toBe('This pass can no longer be used.')
  })
  it('keeps at the gate what the flat wants kept there, until it is written down', async () => {
    const { id } = await pass({ kind: 'delivery', name: '', company: 'Amazon', dropAt: 'gate' })
    const v = await guard.api.gate.admitPass({ passId: id })
    expect(v).toMatchObject({ status: 'leave_at_gate', enteredAt: null, decidedVia: 'pass', dropAt: 'gate' })
    const board = await guard.api.gate.board()
    expect([board.waiting.map((x) => x.id), board.inside]).toEqual([[v.id], []])
    // Nobody is on the way to the flat, so nobody says so.
    expect((await meera.api.me.notifications({})).items).toEqual([])
    await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, visitId: v.id, courier: 'Amazon' })
    expect((await guard.api.gate.board()).waiting).toEqual([])
    expect((await meera.api.me.notifications({})).items.map((n) => n.title)).toEqual(['Amazon parcel at the gate'])
    // Any other goes up to the door.
    const door = await pass({ kind: 'delivery', name: '', company: 'Zepto' })
    expect((await guard.api.gate.admitPass({ passId: door.id })).status).toBe('inside')
  })
  it('finds what a code opens today, though the same digits once opened something else', async () => {
    const { id, code } = await pass()
    await guard.api.gate.admitPass({ passId: id })
    const found = async () => {
      const x = await guard.api.gate.checkCode({ code })
      return [x.type, x.problem]
    }
    expect(await found()).toEqual(['pass', 'This pass has already been used.'])
    const today = istDay(w.clock)
    const permit = async (fromDay: string, toDay: string) => {
      w.later(1000)
      const asked = await meera.api.security.askPermit({ unitId: soc.units[0]!.id, kind: 'goods_out', fromDay, toDay, detail: 'Sofa', contractor: 'Movers' })
      await w.db.update(schema.permits).set({ code, status: 'approved' }).where(eq(schema.permits.id, asked.id))
    }
    // Of two that are both of no use now it is the newer one somebody is holding up.
    await permit('2027-01-04', '2027-01-04')
    expect(await found()).toEqual(['permit', 'This permit is not for today.'])
    await permit(today, today)
    expect(await found()).toEqual(['permit', null])
    const helper = await guard.api.helpers.save({ name: 'Sunita Bai', kind: 'maid' })
    await w.db.update(schema.helpers).set({ code }).where(eq(schema.helpers.id, helper.id))
    expect(await found()).toEqual(['helper', null])
    await guard.api.helpers.block({ helperId: helper.id, reason: 'Theft' })
    expect(await found()).toEqual(['permit', null])
    await w.db.update(schema.permits).set({ status: 'rejected' }).where(eq(schema.permits.societyId, soc.id))
    expect(await found()).toEqual(['helper', 'Not allowed in: Theft'])
  })
  it('refuses early, expired, cancelled and unknown codes with the reason', async () => {
    const later = await pass({ validFrom: new Date(w.clock.getTime() + 3 * HOUR) })
    expect((await guard.api.gate.checkCode({ code: later.code })).problem).toBe('This pass is for later.')
    const soon = await pass({ validTo: new Date(w.clock.getTime() + HOUR) })
    w.later(2 * HOUR)
    expect((await guard.api.gate.checkCode({ code: soon.code })).problem).toBe('This pass has expired.')
    await meera.api.gate.cancelPass({ passId: later.id })
    expect((await guard.api.gate.checkCode({ code: later.code })).problem).toBe('The resident cancelled this pass.')
    expect(await message(guard.api.gate.checkCode({ code: '000000' }))).toContain('No pass has this code')
  })
})

describe('parcels', () => {
  it('hides the code from the gate and checks it on hand-over', async () => {
    await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, courier: 'Blue Dart' })
    const [mine] = await meera.api.gate.parcels({})
    const [theirs] = await guard.api.gate.parcels({})
    expect(mine!.code).toMatch(/^\d{4}$/)
    expect(theirs!.code).toBe('')
    expect(await arun.api.gate.parcels({})).toHaveLength(0)
    expect(await message(guard.api.gate.handOver({ parcelId: mine!.id, code: mine!.code === '1234' ? '4321' : '1234', collectedBy: 'Dev' }))).toContain('That code is not right')
    await guard.api.gate.handOver({ parcelId: mine!.id, code: mine!.code, collectedBy: 'Dev' })
    expect(await meera.api.gate.parcels({})).toHaveLength(0)
  })
  it('is written down once, though the flat’s answer stands on the phones at both gates', async () => {
    const other = await w.person('guard', soc.id, { name: 'Balram' })
    const [v] = await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'delivery', company: 'Amazon' })
    await meera.api.gate.decide({ visitId: v!.id, answer: 'leave_at_gate' })
    expect((await other.api.gate.board()).waiting.map((x) => x.id)).toEqual([v!.id])
    const parcel = { unitId: soc.units[0]!.id, visitId: v!.id, courier: 'Amazon' }
    const both = await Promise.allSettled([guard.api.gate.keepParcel(parcel), other.api.gate.keepParcel(parcel)])
    expect(both.filter((x) => x.status === 'fulfilled')).toHaveLength(1)
    expect(await message(other.api.gate.keepParcel(parcel))).toBe('This parcel has already been written down.')
    expect(await meera.api.gate.parcels({})).toHaveLength(1)
    expect((await other.api.gate.board()).waiting).toEqual([])
    // It is about this flat and this delivery, or about none.
    expect(await message(guard.api.gate.keepParcel({ ...parcel, unitId: soc.units[1]!.id }))).toBe('This parcel has already been written down.')
    await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, courier: 'Amazon' })
    expect(await meera.api.gate.parcels({})).toHaveLength(2)
  })
  it('keeps the words of the app in English on record, whatever language the guard reads', async () => {
    const guardHi = await w.as(guard.token, undefined, 'hi')
    // Of no known company, so the form is filled with what the visit is called on this phone.
    const [v] = await guard.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'delivery' })
    await meera.api.gate.decide({ visitId: v!.id, answer: 'leave_at_gate' })
    const called = (await guardHi.gate.board()).waiting.find((x) => x.id === v!.id)!.name
    expect(called).toBe('डिलीवरी')
    await guardHi.gate.keepParcel({ unitId: soc.units[0]!.id, courier: called })
    expect((await meera.api.me.notifications({})).items[0]!.title).toBe('Delivery parcel at the gate')
    const [mine] = await meera.api.gate.parcels({})
    await guardHi.gate.handOver({ parcelId: mine!.id, code: mine!.code, collectedBy: 'घर के सदस्य' })
    expect((await meera.api.gate.parcels({ status: 'all' }))[0]).toMatchObject({ courier: 'Delivery', collectedBy: 'Household' })
    expect((await guardHi.gate.parcels({ status: 'all' }))[0]).toMatchObject({ courier: 'डिलीवरी', collectedBy: 'घर के सदस्य' })
  })
  it('reminds the flat three days in a row and then once a week, and says how long it has waited', async () => {
    const { id } = await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, courier: 'Blue Dart' })
    const remind = allJobs.find((job) => job.name === 'gate.parcels')!
    const heard: [number, string][] = []
    await meera.api.me.subscribePush({ endpoint: 'https://push.example/meera', p256dh: 'k', auth: 'a' })
    w.later(MINUTE)
    for (let day = 1; day <= 22; day++) {
      w.later(DAY)
      w.platform.sendPush = async (_, m) => {
        heard.push([day, m.title])
        return 'sent'
      }
      await remind.run(w.services)
      if (day === 21) await guard.api.gate.handOver({ parcelId: id, code: (await meera.api.gate.parcels({}))[0]!.code, collectedBy: 'Dev' })
    }
    expect(heard).toEqual([
      [1, 'Blue Dart parcel, here since yesterday'],
      [2, 'Blue Dart parcel, 2 days at the gate'],
      [3, 'Blue Dart parcel, 3 days at the gate'],
      [7, 'Blue Dart parcel, 7 days at the gate'],
      [14, 'Blue Dart parcel, 14 days at the gate'],
      [21, 'Blue Dart parcel, 21 days at the gate'],
    ])
  })
  it('stops the gate from trying codes until one fits, and leaves the way that is written down', async () => {
    const { id } = await guard.api.gate.keepParcel({ unitId: soc.units[0]!.id, courier: 'Blue Dart' })
    const [{ code } = { code: '' }] = await meera.api.gate.parcels({})
    const wrong = Array.from({ length: 6 }, (_, i) => String(1000 + i)).filter((c) => c !== code).slice(0, 5)
    for (const guess of wrong) expect(await message(guard.api.gate.handOver({ parcelId: id, code: guess, collectedBy: 'Nobody' }))).toContain('That code is not right')
    expect(await message(guard.api.gate.handOver({ parcelId: id, code, collectedBy: 'Nobody' }))).toContain('Too many wrong codes')
    await guard.api.gate.handOver({ parcelId: id, withoutCode: true, collectedBy: 'Meera, known to me' })
    const admin = await w.person('admin', soc.id)
    expect((await admin.api.society.audit({ search: 'without the code' })).items[0]!.summary).toBe("Suresh gave A-101's Blue Dart parcel to Meera, known to me without the code")
  })
})

describe('who may do what', () => {
  it('keeps one flat out of another flat’s business', async () => {
    const v = await ask()
    expect(await message(arun.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('We could not find that flat.')
    expect(await message(arun.api.gate.createPass({ unitId: soc.units[0]!.id, kind: 'guest', name: 'X y', validFrom: w.clock, validTo: new Date(w.clock.getTime() + HOUR) }))).toBe('We could not find that flat.')
    expect(await message(arun.api.gate.rules({ unitId: soc.units[0]!.id }))).toBe('We could not find that flat.')
  })
  it('follows who lives in the flat, not who owns it, and starts the day they moved in', async () => {
    await ask({ name: 'Old friend' })
    // Meera lets her flat to Kavya, who moves in tomorrow.
    await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.userId, meera.userId))
    w.later(24 * HOUR)
    const kavya = await w.person('resident', soc.id, { name: 'Kavya', unitIds: [soc.units[0]!.id], relation: 'tenant' })
    await w.db.update(schema.residents).set({ createdAt: w.clock }).where(eq(schema.residents.userId, kavya.userId))
    w.later(MINUTE)
    const v = await ask({ name: 'Rohit' })
    expect((await kavya.api.gate.history({})).items.map((x) => x.name)).toEqual(['Rohit'])
    expect((await meera.api.gate.history({})).items).toHaveLength(0)
    expect(await meera.api.gate.ringing()).toHaveLength(0)
    expect(await message(meera.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('We could not find that flat.')
    expect((await kavya.api.gate.decide({ visitId: v.id, answer: 'approve' })).decidedBy).toBe('Kavya')
  })
  it('keeps one society out of another', async () => {
    const other = await w.society('NEE')
    const outsider = await w.person('guard', other.id)
    const v = await ask()
    expect(await message(outsider.api.gate.letIn({ visitId: v.id }))).toBe('We could not find that visit.')
    expect(await message(outsider.api.gate.askFlat({ unitIds: [soc.units[0]!.id], kind: 'guest', name: 'Rohit' }))).toBe('We could not find that flat.')
    expect((await outsider.api.gate.board()).waiting).toHaveLength(0)
    const { code } = await meera.api.gate.createPass({ unitId: soc.units[0]!.id, kind: 'guest', name: 'Priya', validFrom: w.clock, validTo: new Date(w.clock.getTime() + HOUR) })
    expect(await message(outsider.api.gate.checkCode({ code }))).toContain('No pass has this code')
  })
  it('lets a guard ring a flat, and never read a whole number afterwards', async () => {
    await meera.api.gate.setRules({ unitId: soc.units[0]!.id, delivery: 'ask', cab: 'ask', homePhone: '9811200001', callFirst: true })
    const v = await ask({ phone: '9811200002' })
    expect(v).toMatchObject({ phone: '98xxxxxx02', homePhone: '9811200001' })
    expect((await guard.api.gate.board()).waiting[0]).toMatchObject({ phone: '98xxxxxx02', homePhone: '9811200001' })
    expect(await guard.api.gate.recordCall({ visitId: v.id, answer: 'approve' })).toMatchObject({ phone: '98xxxxxx02', homePhone: '98xxxxxx01' })
    expect((await guard.api.gate.log({})).items[0]).toMatchObject({ phone: '98xxxxxx02', homePhone: '98xxxxxx01' })
    // The same line by itself, for a message that points at it.
    expect(await guard.api.gate.visit({ visitId: (await guard.api.gate.log({})).items[0]!.id })).toEqual((await guard.api.gate.log({})).items[0])
    const pass = await meera.api.gate.createPass({ unitId: soc.units[0]!.id, kind: 'guest', name: 'Priya', phone: '9811200003', validFrom: w.clock, validTo: new Date(w.clock.getTime() + HOUR) })
    expect(await guard.api.gate.checkCode({ code: pass.code })).toMatchObject({ pass: { phone: '98xxxxxx03' } })
    // The office and the flat itself see them whole.
    const admin = await w.person('admin', soc.id)
    for (const who of [admin, meera]) expect((who === admin ? await admin.api.gate.log({}) : await meera.api.gate.history({})).items[0]).toMatchObject({ phone: '9811200002', homePhone: '9811200001' })
  })
  it('refuses roles that have no business at the gate', async () => {
    const plumber = await w.person('technician', soc.id)
    expect(await message(plumber.api.gate.board())).toBe('Your role does not allow this.')
    expect(await message(meera.api.gate.board())).toBe('Your role does not allow this.')
    expect(await message(guard.api.gate.decide({ visitId: 'vis_x', answer: 'approve' }))).toBe('Your role does not allow this.')
    expect(await message((await w.as(null)).gate.board())).toBe('Please sign in again.')
  })
  it('gives a resident who is still waiting for approval nothing to answer', async () => {
    const newcomer = await w.person('resident', soc.id, { unitIds: [soc.units[0]!.id], status: 'pending' })
    const v = await ask()
    expect(await newcomer.api.gate.ringing()).toEqual([])
    expect(await message(newcomer.api.gate.decide({ visitId: v.id, answer: 'approve' }))).toBe('The office has to confirm your flat first.')
  })
  it('lets head office look into one society at a time, and only its own', async () => {
    const hq = await w.person('hq', null)
    expect(await message(hq.api.gate.log({}))).toBe('Choose a society first.')
    await ask()
    expect((await (await w.as(hq.token, soc.id)).gate.log({})).items).toHaveLength(1)
    const rivalOrg = 'org_rival'
    await w.db.insert(schema.orgs).values({ id: rivalOrg, name: 'Rival' })
    const rival = await w.person('hq', null, { orgId: rivalOrg })
    expect(await message((await w.as(rival.token, soc.id)).gate.log({}))).toBe('Choose a society first.')
  })
})
