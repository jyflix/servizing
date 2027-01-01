import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { desc, eq, inArray } from 'drizzle-orm'
import { parseAst } from 'vite'
import { beforeAll, describe, expect, it } from 'vitest'
import type { z } from 'zod'
import { inHindi } from '@shared/say'
import { atTime, HOUR, istDay, MINUTE } from '@shared/time'
import { createApp } from '../app'
import { schema } from '../db/client'
import { appRouter } from '../router'
import { World } from './harness'

const HINDI = /[\u0900-\u097f]/
/** Two English words in a row are the beginning of an English sentence. Names such as "UPI transaction ID" are not. */
const ENGLISH = /\b[a-z]{2,} [a-z]{2,}\b/
/** What is wrong with the Hindi for this English, or null. */
function faultIn(en: string | null, hi: string): string | null {
  if (!HINDI.test(hi)) return 'has no Hindi'
  if (ENGLISH.test(hi)) return 'leaves English in its Hindi'
  if (/[!\u2013\u2014]/.test(hi)) return 'shouts or has a long dash'
  if (en !== null && /[.?]$/.test(en) !== /[।?]$/.test(hi)) return 'does not end the same way in both languages'
  return null
}

// ── The source ───────────────────────────────────────────────────────
interface Node {
  type: string
  start: number
  [key: string]: unknown
}
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && typeof (v as Node).type === 'string'
const under = (node: Node): Node[] => Object.values(node).flatMap((v) => (Array.isArray(v) ? v : [v])).filter(isNode)

/** Everything this expression can turn out to say, with `…` for what is only known later. Null when it is made somewhere else. */
function saying(node: Node): string[] | null {
  if (node.type === 'Literal') return typeof node.value === 'string' ? [node.value] : null
  if (node.type === 'TemplateLiteral') return [(node.quasis as Quasi[]).map((q) => q.value.cooked).join('…')]
  if (node.type === 'ConditionalExpression') return [...(saying(node.consequent as Node) ?? []), ...(saying(node.alternate as Node) ?? [])]
  return null
}
type Quasi = Node & { value: { cooked: string } }
/** The words put into the gaps of a template when there is nothing better: the `'Someone'` of `${name ?? 'Someone'}`. */
function fillers(node: Node): string[] {
  const look = (n: Node): string[] => {
    if (n.type === 'Literal') return typeof n.value === 'string' ? [n.value] : []
    if (n.type === 'TemplateElement') return [(n as Quasi).value.cooked]
    if (n.type === 'ConditionalExpression') return [n.consequent as Node, n.alternate as Node].flatMap(look)
    return n.type === 'CallExpression' || n.type === 'MemberExpression' ? [] : under(n).flatMap(look)
  }
  return node.type === 'TemplateLiteral' ? (node.expressions as Node[]).flatMap(look) : []
}

/** Where the English stands among the arguments. The Hindi comes right after it. */
const SPEAKS = new Map([['refuse', 0], ['conflict', 0], ['forbid', 0], ['tooMany', 0], ['say', 0], ['need', 0], ['t', 0], ['Refusal', 1], ['limit', 3]])
interface Said {
  at: string
  en: string[]
  hi: Node | undefined
}
/** Every sentence in this file that is said in two languages, or should be. */
function sentencesIn(file: string): Said[] {
  const code = readFileSync(file, 'utf8')
  const found: Said[] = []
  const look = (node: Node, pairs: boolean) => {
    const at = `${file}:${code.slice(0, node.start).split('\n').length}`
    if (node.type === 'CallExpression' || node.type === 'NewExpression') {
      const callee = node.callee as Node
      const name = ((callee.type === 'MemberExpression' ? callee.property : callee) as { name?: string }).name ?? ''
      const [en, hi] = (node.arguments as Node[]).slice(SPEAKS.get(name) ?? Infinity)
      // Both at once, `refuse(...CHANGED)`, is found where the pair is written.
      const english = en && en.type !== 'SpreadElement' && saying(en)
      if (english) found.push({ at, en: name === 'need' ? english.map((what) => `Enter ${what}.`) : english, hi })
    }
    if (node.type === 'ArrayExpression' && pairs) {
      const [en, hi] = node.elements as Node[]
      const english = en && saying(en)
      if (english) found.push({ at, en: english, hi })
    }
    // `const CHANGED: Pair = […]`, and whatever a function gives back that says it returns one.
    const type = ((node.type === 'VariableDeclarator' ? (node.id as Node).typeAnnotation : node.returnType) ?? null) as (Node & { end: number }) | null
    const own = type ? /\bPair\b/.test(code.slice(type.start, type.end)) : pairs
    under(node).forEach((n) => look(n, own))
  }
  look(parseAst(code, { lang: 'ts' }) as unknown as Node, false)
  return found
}
const filesIn = (dir: string): string[] => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !/\.(test|testkit)\.ts$/.test(f)).map((f) => join(dir, f))

describe('what the server says no with', () => {
  const said = ['server/core', 'server/modules', 'shared'].flatMap(filesIn).concat('server/app.ts').flatMap(sentencesIn)

  it('is written in both languages', () => {
    const wrong = said.flatMap(({ at, en, hi }) => {
      if (!hi) return [`${at} has no Hindi: ${en.join(' / ')}`]
      const hindi = saying(hi)
      if (!hindi) return []
      const faults = [...hindi.map((h, i) => faultIn(hindi.length === en.length ? en[i]! : null, h)), ...fillers(hi).map((w) => (/[A-Za-z]{2}/.test(w) ? 'leaves English in its Hindi' : null))]
      return faults.filter((f) => f !== null).map((f) => `${at} ${f}: ${en.join(' / ')}`)
    })
    expect(said.length).toBeGreaterThan(400)
    expect(wrong).toEqual([])
  })

  it('says the same thing the same way everywhere', () => {
    const known = new Map<string, string>()
    const wrong: string[] = []
    for (const { at, en, hi } of said) {
      const hindi = hi && saying(hi)
      // With a gap in it, two sentences can look alike and be about different things.
      if (hindi?.length !== en.length) continue
      for (const [i, english] of en.entries()) {
        if (english.includes('…')) continue
        const before = known.get(english) ?? hindi[i]!
        known.set(english, before)
        if (before !== hindi[i]) wrong.push(`${at} ${english} "${before}" elsewhere, "${hindi[i]}" here`)
      }
    }
    expect(wrong).toEqual([])
  })
})

// ── The rules for every field ────────────────────────────────────────
/** Every message of our own in this schema and everything below it. */
function messagesIn(schema: z.core.$ZodType, seen = new Set<unknown>()): string[] {
  const look = (v: unknown): string[] => {
    if (typeof v !== 'object' || v === null || seen.has(v)) return []
    seen.add(v)
    if (Array.isArray(v)) return v.flatMap(look)
    if (!('_zod' in v)) return Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null ? Object.values(v).flatMap(look) : []
    const { def } = (v as { _zod: { def: Record<string, unknown> } })._zod
    const said = typeof def.error === 'function' ? (def.error({ code: 'custom', input: undefined }) as string | { message?: string } | undefined) : undefined
    const message = typeof said === 'string' ? said : said?.message
    return [...(message ? [message] : []), ...Object.values(def).flatMap(look)]
  }
  return look(schema)
}

describe('what is wrong with a field', () => {
  it('can be said in Hindi, for every field of every procedure', () => {
    const procedures = Object.entries(appRouter._def.procedures as unknown as Record<string, { _def: { inputs: z.core.$ZodType[] } }>)
    const found = procedures.flatMap(([name, { _def }]) => _def.inputs.flatMap((input) => messagesIn(input)).map((message) => ({ name, message })))
    expect(new Set(found.map((f) => f.message)).size).toBeGreaterThan(100)
    const wrong = found.flatMap(({ name, message }) => {
      const hi = inHindi(message)
      const fault = hi === undefined ? 'has no Hindi, see say() in shared/say.ts' : faultIn(message, hi)
      return fault ? [`${name} ${fault}: ${message}`] : []
    })
    expect([...new Set(wrong)]).toEqual([])
  })
})

// ── The answers ──────────────────────────────────────────────────────
type Someone = { token: string }

describe('somebody who reads Hindi', () => {
  let w: World
  let app: ReturnType<typeof createApp>
  let soc: Awaited<ReturnType<World['society']>>
  let guard: Someone
  let resident: Someone
  let home: string
  beforeAll(async () => {
    w = await World.create()
    app = createApp(w.services)
    soc = await w.society()
    home = soc.units[0]!.id
    guard = await w.person('guard', soc.id)
    resident = await w.person('resident', soc.id, { unitIds: [home] })
  }, 60_000)

  const headersOf = (who: Someone | null, lang?: string) => ({ ...(who && { authorization: `Bearer ${who.token}` }), ...(lang && { 'x-lang': lang }) })
  const post = async <T>(who: Someone | null, procedure: string, input: unknown, lang?: string, to = app): Promise<T> =>
    (await to.request(`http://test/api/trpc/${procedure}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headersOf(who, lang) }, body: JSON.stringify({ json: input }) })).json() as Promise<T>
  /** What the page gets to show. */
  const ask = async (...call: Parameters<typeof post>): Promise<string> => (await post<{ error: { json: { message: string } } }>(...call)).error.json.message

  it('is refused in the language of the page', async () => {
    const both = async (...call: [who: Someone | null, procedure: string, input: unknown]) => [await ask(...call), await ask(...call, 'hi')]
    // A refusal, a noun that is not there, a rule for a field, a role that may not, and nobody at all.
    expect(await both(guard, 'gate.checkCode', { code: '999999' })).toEqual(['No pass has this code. Check the digits, or ring the flat.', 'यह कोड किसी पास का नहीं है। अंक फिर से देखें, या फ्लैट की घंटी बजाएं।'])
    expect(await both(guard, 'gate.letIn', { visitId: 'vis_nobody' })).toEqual(['We could not find that visit.', 'यह एंट्री नहीं मिली।'])
    expect(await both(guard, 'gate.askFlat', { unitIds: [], kind: 'guest' })).toEqual(['Choose a flat.', 'फ्लैट चुनें।'])
    expect(await both(resident, 'gate.checkCode', { code: '999999' })).toEqual(['Your role does not allow this.', 'आपको यह करने की अनुमति नहीं है।'])
    expect(await both(null, 'gate.checkCode', { code: '999999' })).toEqual(['Please sign in again.', 'कृपया फिर से साइन इन करें।'])
    // Nobody is answered in a language we do not speak.
    expect(await ask(guard, 'gate.askFlat', { unitIds: [], kind: 'guest' }, 'mr')).toBe('Choose a flat.')
  })

  it('never hears the words of a programmer', async () => {
    const long = { unitIds: ['unt_1'], kind: 'guest', gate: 'x'.repeat(41) }
    expect(await ask(guard, 'gate.askFlat', long)).toBe('Keep this under 40 characters.')
    expect(await ask(guard, 'gate.askFlat', long, 'hi')).toBe('इसे 40 अक्षरों से छोटा रखें।')
    // These rules have no words of their own.
    expect(await ask(guard, 'gate.askFlat', { ...long, gate: 'Main gate', people: 31 })).toBe('Check what you entered and try again.')
    expect(await ask(guard, 'gate.askFlat', { ...long, gate: 'Main gate', kind: 'ghost' }, 'hi')).toBe('आपने जो भरा है उसे देखकर फिर कोशिश करें।')
    expect(await ask(guard, 'gate.letIn', { visitId: 'v'.repeat(61) })).toBe('Keep this under 60 characters.')
    expect(await ask(guard, 'gate.letIn', { visitId: 'v'.repeat(61) }, 'hi')).toBe('इसे 60 अक्षरों से छोटा रखें।')
    // A page from before an update asks for something that has gone since.
    expect(await ask(guard, 'gate.openSesame', {})).toBe('We could not read that. Please reload the page and try again.')
    expect(await ask(guard, 'gate.openSesame', {}, 'hi')).toBe('यह ठीक से नहीं पहुंचा। पेज दोबारा खोलकर फिर कोशिश करें।')
  })

  it('is told in Hindi even that the database is gone', async () => {
    const down = createApp({ ...w.services, db: new Proxy(w.db, { get: () => () => { throw new Error('the database went away') } }) })
    expect(await ask(guard, 'me.testAlert', undefined, undefined, down)).toBe('Something went wrong on our side. Please try again.')
    expect(await ask(guard, 'me.testAlert', undefined, 'hi', down)).toBe('हमारी तरफ़ से कुछ गड़बड़ हुई। फिर कोशिश करें।')
  })

  it('is told why a pass is no good, and why a photo is not taken', async () => {
    const { code } = await (await w.as(resident.token)).gate.createPass({ unitId: home, kind: 'guest', name: 'Rohit', validFrom: new Date(+w.clock + 5 * HOUR), validTo: new Date(+w.clock + 9 * HOUR) })
    const look = async (lang: string) => (await post<{ result: { data: { json: { problem: string } } } }>(guard, 'gate.checkCode', { code }, lang)).result.data.json.problem
    expect([await look('en'), await look('hi')]).toEqual(['This pass is for later.', 'यह पास बाद के लिए है।'])
    const send = async (lang: string) => ((await (await app.request('http://test/api/files?kind=avatar', { method: 'POST', headers: headersOf(guard, lang), body: 'not a picture' })).json()) as { message: string }).message
    expect([await send('en'), await send('hi')]).toEqual(['Please use a JPG, PNG or WebP photo, or a PDF.', 'JPG, PNG या WebP फ़ोटो चुनें, या PDF।'])
  })

  it('gets messages with the names of jobs, the days and the places in Hindi', async () => {
    const here = await w.society('HIN')
    const unitId = here.units[0]!.id
    const meera = await w.person('resident', here.id, { unitIds: [unitId] })
    const raju = await w.person('technician', here.id, { name: 'राजू', skills: ['plumber'] })
    const anil = await w.person('supervisor', here.id, { name: 'अनिल' })
    const farah = await w.person('admin', here.id, { name: 'फ़राह' })
    await w.db.update(schema.users).set({ lang: 'hi' }).where(inArray(schema.users.id, [meera, raju, anil, farah].map((p) => p.userId)))
    const last = async (who: { userId: string }) => {
      const [n] = await w.db.select().from(schema.notifications).where(eq(schema.notifications.userId, who.userId)).orderBy(desc(schema.notifications.createdAt)).limit(1)
      w.later(MINUTE)
      return [n?.title, n?.body]
    }

    const { id: ticketId } = await meera.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId, title: 'Water under the sink' })
    expect(await last(anil)).toEqual(['नई शिकायत #1', 'नल या पाइप टपक रहा, A-101. "Water under the sink"'])
    await anil.api.tickets.assign({ ticketId, userId: raju.userId })
    expect(await last(raju)).toEqual(['नया काम: नल या पाइप टपक रहा', '#1, A-101. "Water under the sink"'])
    await raju.api.tickets.act({ ticketId, action: 'travel' })
    await raju.api.tickets.act({ ticketId, action: 'start' })
    w.later(MINUTE)
    await raju.api.tickets.act({ ticketId, action: 'hold', holdReason: 'part', until: atTime('2026-12-31', '11:00') })
    expect(await last(meera)).toEqual(['काम रुका हुआ है', 'Water under the sink. पुर्ज़ा आना बाकी है, कल 11:00 am तक।'])

    const leave = await raju.api.team.askLeave({ fromDay: '2027-01-04', toDay: '2027-01-06', reason: 'घर पर काम है' })
    expect(await last(anil)).toEqual(['राजू ने छुट्टी मांगी', 'सोम, 4 जनवरी से बुध, 6 जनवरी. घर पर काम है'])
    await anil.api.team.decideLeave({ leaveId: leave.id, approve: true })
    expect(await last(raju)).toEqual(['छुट्टी मंज़ूर', 'सोम, 4 जनवरी से बुध, 6 जनवरी'])
    await anil.api.team.markFor({ userId: raju.userId, day: '2026-12-30', status: 'absent' })
    expect((await last(raju))[0]).toBe('बुध, 30 दिसंबर: गैरहाज़िर')

    const { id: amenityId } = await farah.api.amenities.save({ name: 'Party hall', kind: 'hall', capacity: 1, shared: false, slotMinutes: 240, opensAt: '10:00', closesAt: '22:00', pricePaise: 0, weeklyLimit: 4, advanceDays: 90, needsApproval: true })
    const { slots } = await meera.api.amenities.slots({ amenityId, day: '2027-01-02' })
    const { id: bookingId } = await meera.api.amenities.book({ amenityId, unitId, startsAt: slots[0]!.startsAt, people: 1 })
    expect(await last(farah)).toEqual(['A-101 ने पार्टी हॉल मांगा है', 'शनि, 2 जनवरी, 10:00 am से 2:00 pm. कृपया मंज़ूर या मना करें।'])
    await farah.api.amenities.cancel({ bookingId, reason: 'छत टपक रही है' })
    expect(await last(meera)).toEqual(['पार्टी हॉल बुकिंग: रद्द', 'शनि, 2 जनवरी, 10:00 am से 2:00 pm. छत टपक रही है'])

    const { id: permitId } = await meera.api.security.askPermit({ unitId, kind: 'goods_out', fromDay: '2026-12-31', toDay: '2027-01-02', detail: 'एक मेज़' })
    expect(await last(farah)).toEqual(['सामान बाहर ले जाना: A-101', 'गुरु, 31 दिसंबर से शनि, 2 जनवरी. कृपया मंज़ूर या मना करें।'])
    await farah.api.security.decidePermit({ permitId, approve: true })
    expect((await last(meera))[1]).toMatch(/^गुरु, 31 दिसंबर से शनि, 2 जनवरी\. गेट पर कोड \d{6} दिखाएं।$/)
  })

  it('reads what the app has written by itself, which stays in English on record', async () => {
    const both = async <T>(who: Someone, procedure: string, input: unknown, pick: (out: T) => unknown) => {
      const read = async (lang: string) => {
        const res = await app.request(`http://test/api/trpc/${procedure}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`, { headers: headersOf(who, lang) })
        return pick(((await res.json()) as { result: { data: { json: T } } }).result.data.json)
      }
      return [await read('en'), await read('hi')]
    }
    const { admin, ramesh, supervisor } = { admin: await w.person('admin', soc.id), ramesh: await w.person('technician', soc.id, { name: 'Ramesh Kumar', skills: ['plumber'] }), supervisor: await w.person('supervisor', soc.id) }

    // A guest who gave no name.
    await post(guard, 'gate.askFlat', { unitIds: [home], kind: 'guest' })
    expect(await both<{ name: string }[]>(resident, 'gate.ringing', null, (list) => list.map((v) => v.name))).toEqual([['Guest'], ['मेहमान']])
    expect((await w.db.select({ name: schema.visits.name }).from(schema.visits)).map((v) => v.name)).toEqual(['Guest'])

    // A job that lost the person who had it.
    const { id: ticketId } = await (await w.as(resident.token)).tickets.raise({ category: 'plumbing', sub: 'leak', unitId: home })
    await supervisor.api.tickets.assign({ ticketId, userId: ramesh.userId })
    await admin.api.team.suspend({ id: ramesh.membershipId })
    expect(await both<{ events: { note: string }[] }>(supervisor, 'tickets.get', { ticketId }, (t) => t.events.at(-1)!.note)).toEqual(['Ramesh Kumar is not available, so this job is waiting for someone else.', 'Ramesh Kumar उपलब्ध नहीं हैं, इसलिए यह काम किसी और को मिलेगा।'])

    // A check that went away with its machine.
    const { id: assetId } = await admin.api.assets.save({ name: 'Borewell pump', kind: 'pump' })
    await admin.api.assets.savePlan({ assetId, title: 'Weekly check', everyDays: 7, checklist: [{ label: 'Oil', kind: 'tick' }], nextOn: istDay(w.clock) })
    await admin.api.assets.archive({ what: 'asset', id: assetId })
    expect(await both<{ items: { note: string }[] }>(admin, 'assets.work', { status: 'closed' }, (work) => work.items.map((x) => x.note))).toEqual([['The equipment was taken out of use.'], ['मशीन काम से हटा दी गई।']])
  })
})
