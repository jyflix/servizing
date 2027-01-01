import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beforeEach, describe, expect, it } from 'vitest'
import type { VisitKind } from '@shared/visits'
import { createApp } from '../app'
import type { PushPayload } from '../core/platform'
import { World } from '../test/harness'

/** A notification as it lies on a phone. */
interface Shown {
  title: string
  body: string
  tag?: string
  data?: Record<string, unknown>
  actions?: { action: string; title: string }[]
  silent?: boolean
}
type Handler = (event: { waitUntil: (work: Promise<unknown>) => void; [key: string]: unknown }) => void

/** A phone with the app's own service worker on it, as it is in the file the server hands out. `reach` is what the network makes of its answer. */
function phone(reach: (path: string, init: RequestInit) => Promise<Response> = async () => Response.json({})) {
  const on: Record<string, Handler> = {}
  const shown: Shown[] = []
  const opened: string[] = []
  const sent: unknown[] = []
  const self = {
    addEventListener: (name: string, handler: Handler) => void (on[name] = handler),
    registration: {
      showNotification: async (title: string, o: Omit<Shown, 'title'>) => {
        // One with the same tag takes the place of the one before.
        const before = shown.findIndex((n) => o.tag && n.tag === o.tag)
        if (before >= 0) shown.splice(before, 1)
        shown.push({ title, ...o })
      },
    },
    clients: { matchAll: async () => [], openWindow: async (url: string) => void opened.push(url) },
  }
  const fetch = (path: string, init: RequestInit) => (sent.push(JSON.parse(String(init.body))), reach(path, init))
  // Nobody here waits for the line to come back.
  const setTimeout = (next: () => void) => void queueMicrotask(next)
  runInNewContext(readFileSync('web/public/sw.js', 'utf8'), { self, fetch, location: { origin: 'https://app.example' }, URL, crypto, setTimeout })
  const fire = async (name: string, event: Record<string, unknown>) => {
    const work: Promise<unknown>[] = []
    on[name]!({ ...event, waitUntil: (p) => void work.push(p) })
    await Promise.all(work)
  }
  return {
    shown, opened, sent,
    /** What goes over the wire is text. */
    receive: (m: unknown) => fire('push', { data: { json: () => JSON.parse(JSON.stringify(m)) as unknown } }),
    async tap(action: string) {
      const notification = shown.at(-1)!
      await fire('notificationclick', { action, notification: { ...notification, close: () => void shown.splice(shown.indexOf(notification), 1) } })
    },
  }
}

describe('the gate on a locked phone', () => {
  let w: World
  let soc: Awaited<ReturnType<World['society']>>
  let guard: Awaited<ReturnType<World['person']>>
  let pushes: { to: string; m: PushPayload; urgent: boolean }[]
  const home = () => [soc.units[0]!.id]

  beforeEach(async () => {
    w = await World.create()
    soc = await w.society()
    guard = await w.person('guard', soc.id, { name: 'Suresh' })
    pushes = []
    w.platform.sendPush = async (to, m, { urgent }) => {
      pushes.push({ to: to.endpoint.split('/').at(-1)!, m, urgent })
      return 'sent'
    }
  })
  /** Somebody at home who reads this language and has alerts on. */
  async function reads(lang: 'en' | 'hi', name: string) {
    const p = await w.person('resident', soc.id, { name, unitIds: home() })
    await p.api.me.update({ lang })
    await p.api.me.subscribePush({ endpoint: `https://push.example/${lang}`, p256dh: 'k', auth: 'a' })
    return p
  }
  const ask = async (kind: VisitKind, name: string, company = '') => (await guard.api.gate.askFlat({ unitIds: home(), kind, name, company }))[0]!
  /** Everything sent to the phone that reads this language, once it has been sent. */
  const heard = async (lang: string, n: number) => {
    for (let i = 0; i < 50 && pushes.filter((p) => p.to === lang).length < n; i++) await new Promise((done) => setTimeout(done, 5))
    return pushes.filter((p) => p.to === lang)
  }

  it('asks and answers in the words of whoever reads it, and for a child in the words for a child', async () => {
    await reads('en', 'Meera')
    await reads('hi', 'Kamla')
    await ask('guest', 'Rohit')
    await ask('child_exit', 'Aarav')
    const story = async (lang: string, i: number, tap: string) => {
      const p = phone()
      await p.receive((await heard(lang, 2))[i]!.m)
      const asked = [p.shown[0]!.title, ...p.shown[0]!.actions!.map((a) => a.title)]
      await p.tap(tap)
      expect(p.sent).toEqual([{ json: { visitId: pushes.filter((x) => x.to === lang)[i]!.m.data!.visitId, answer: tap } }])
      expect(p.shown).toHaveLength(1)
      return [...asked, p.shown[0]!.title, p.shown[0]!.body]
    }
    expect(await story('en', 0, 'approve')).toEqual(['Rohit is at the gate', 'Let in', 'No', 'Rohit may come in', 'The guard has your answer.'])
    expect(await story('en', 1, 'approve')).toEqual(['Aarav wants to go out alone', 'Allow', 'No', 'Aarav may go out', 'The guard has your answer.'])
    expect(await story('en', 1, 'deny')).toEqual(['Aarav wants to go out alone', 'Allow', 'No', 'Aarav may not go out', 'The guard has your answer.'])
    expect(await story('hi', 0, 'deny')).toEqual(['गेट पर मेहमान: Rohit', 'आने दें', 'नहीं', 'Rohit को अंदर नहीं आने दिया', 'गार्ड को आपका जवाब मिल गया।'])
    expect(await story('hi', 1, 'approve')).toEqual(['Aarav को अकेले बाहर जाना है', 'जाने दें', 'नहीं', 'Aarav को बाहर जाने दिया', 'गार्ड को आपका जवाब मिल गया।'])
  })

  it('says so when the answer does not count any more, in the words of whoever reads it, and opens the app', async () => {
    const meera = await reads('en', 'Meera')
    const kamla = await reads('hi', 'Kamla')
    const v = await ask('guest', 'Rohit')
    const app = createApp(w.services)
    const signedIn = (token: string) => phone((path, init) => Promise.resolve(app.request(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${token}` } })))
    const [hers, theirs] = [signedIn(meera.token), signedIn(kamla.token)]
    await hers.receive((await heard('en', 1))[0]!.m)
    await theirs.receive((await heard('hi', 1))[0]!.m)
    await hers.tap('deny')
    expect(hers.shown).toMatchObject([{ title: 'Rohit may not come in', body: 'The guard has your answer.', silent: true }])
    await theirs.tap('approve')
    expect(theirs.shown).toMatchObject([{ title: 'Rohit: आपका जवाब नहीं पहुंचा', body: 'Meera ने इसका जवाब पहले ही दे दिया है।', tag: `visit-${v.id}`, data: { link: `/resident/gate?visit=${v.id}` } }])
    expect([hers.opened, theirs.opened]).toEqual([[], [`https://app.example/resident/gate?visit=${v.id}`]])
    // Once the sign-in has ended nothing can be answered from here, and that is said as well.
    const out = signedIn('gone')
    await out.receive((await heard('en', 1))[0]!.m)
    await out.tap('approve')
    expect(out.shown).toMatchObject([{ title: 'Rohit: your answer did not go through', body: 'Please sign in again.' }])
  })

  it('tries again when the phone has no line yet, as one and the same answer, and says so when there is none', async () => {
    await reads('en', 'Meera')
    await ask('guest', 'Rohit')
    const m = (await heard('en', 1))[0]!.m
    const taps = new Set<unknown>()
    const patchy = (fails: number) =>
      phone(async (_, { headers }) => {
        taps.add((headers as Record<string, string>)['x-tap'])
        if (fails-- > 0) throw new TypeError('Failed to fetch')
        return Response.json({})
      })
    const waking = patchy(2)
    await waking.receive(m)
    await waking.tap('approve')
    expect([waking.sent.length, taps.size, waking.opened]).toEqual([3, 1, []])
    expect(waking.shown).toMatchObject([{ title: 'Rohit may come in' }])
    const dead = patchy(9)
    await dead.receive(m)
    await dead.tap('approve')
    expect(dead.shown).toMatchObject([{ title: 'Rohit: your answer did not go through', body: 'There was no connection. Open the app to answer.' }])
    expect(dead.opened).toHaveLength(1)
  })

  it('still has words for a message from a server that sends none', async () => {
    const p = phone()
    const old = { title: 'Rohit is at the gate', body: '', kind: 'visit_ring', tag: 'visit-1', link: '/', data: { visitId: '1' } }
    await p.receive(old)
    expect(p.shown[0]!.actions!.map((a) => a.title)).toEqual(['Let in', 'No'])
    await p.tap('deny')
    expect(p.shown).toMatchObject([{ title: 'Not allowed in', body: 'The guard has your answer.' }])
    // Nothing else can be answered from where it lies.
    await p.receive({ title: 'A new notice', body: '', kind: 'notice', link: '/' })
    expect(p.shown.at(-1)!.actions).toEqual([])
  })

  it('takes the question off the phone when the guard has decided alone, and says so', async () => {
    await reads('en', 'Meera')
    await reads('hi', 'Kamla')
    const v = await ask('child_exit', 'Aarav')
    w.later(61_000)
    await guard.api.gate.override({ visitId: v.id, reason: 'Goes to school at this hour' })
    const p = phone()
    for (const { m } of await heard('en', 2)) await p.receive(m)
    expect(p.shown).toHaveLength(1)
    expect(p.shown[0]).toMatchObject({ title: 'Aarav was let out without your answer', body: 'Nobody at A-101 answered, so Suresh decided at the gate. The reason is in the app.', actions: [], data: { link: `/resident/gate?visit=${v.id}` } })
    // A child is on the way out, so it does not wait until the phone is picked up.
    expect((await heard('en', 2))[1]!.urgent).toBe(true)
    expect((await heard('hi', 2))[1]!.m.title).toBe('Aarav को आपके जवाब के बिना बाहर जाने दिया गया')
  })

  it('calls whoever gave no name by the company or by what they are, and never twice', async () => {
    await reads('en', 'Meera')
    await reads('hi', 'Kamla')
    await ask('delivery', '', 'Amazon')
    await ask('delivery', 'Ravi', 'Zepto')
    await ask('guest', '')
    expect((await heard('en', 3)).map((p) => p.m.title)).toEqual(['Amazon is at the gate', 'Zepto, Ravi is at the gate', 'Guest is at the gate'])
    expect((await heard('hi', 3)).map((p) => p.m.title)).toEqual(['गेट पर डिलीवरी: Amazon', 'गेट पर डिलीवरी: Zepto, Ravi', 'गेट पर मेहमान'])
  })
})
