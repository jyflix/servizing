import { getTableColumns, is, sql } from 'drizzle-orm'
import { getTableConfig, PgTable } from 'drizzle-orm/pg-core'
import { beforeAll, describe, expect, it } from 'vitest'
import { newId } from '@shared/ids'
import { receives, type LiveEvent, type Listener } from '@shared/live'
import { DAY, HOUR, MINUTE } from '@shared/time'
import { createApp } from '../app'
import { createContext } from '../core/context'
import { runDueJobs } from '../core/jobs'
import { resetLimits } from '../core/limit'
import { rows, schema, type Db } from '../db/client'
import { allJobs } from '../jobs'
import { appRouter } from '../router'
import { PEOPLE, PICTURES, PRIVATE, TABLE, whoMay, type Case, type Who } from './access'
import { furnish, nobody, staffOf, THEIRS, type House, type Person } from './furnish'
import { message } from './harness'

const NAMES = Object.keys(appRouter._def.procedures)
const AREAS = [...new Set(NAMES.map((name) => name.split('.')[0]!))]
/** The rules for one area of the API, one line for each way of asking. */
const rulesOf = (area: string) =>
  NAMES.filter((name) => name.startsWith(`${area}.`) && name in TABLE).flatMap((name) => {
    const rule = TABLE[name as keyof typeof TABLE] as Case | Record<string, Case>
    const ways = typeof rule.may === 'string' ? [['', rule as Case] as const] : Object.entries(rule as Record<string, Case>)
    return ways.map(([way, c]) => ({ name, title: way ? `${name} (${way})` : name, may: whoMay(c.may), ask: c.ask }))
  })
type Rule = ReturnType<typeof rulesOf>[number]

let h: House
let callers: Record<Who, Person | null>
interface Heard {
  who: Who
  text: string
}
/** Who has a screen open, and what has reached anybody's phone. */
const screens = new Map<Who, Listener>()
const phones: Heard[] = []
/** Everything anybody is told between this call and the one it gives back. */
function listen(): () => Heard[] {
  const { events } = h.w
  const [phonesBefore, eventsBefore] = [phones.length, events.length]
  return () => {
    const shown = events.slice(eventsBefore).flatMap((e) => [...screens].filter(([, listener]) => e.type !== 'refresh' && receives(e, listener)).map(([who]) => ({ who, text: JSON.stringify(e.data) })))
    return [...phones.slice(phonesBefore), ...shown]
  }
}
/** What was said to somebody who may not know it. */
const slips = ({ who, text }: Heard, asked = ''): string[] =>
  Object.entries(PRIVATE).flatMap(([what, { word, may }]) => (text.includes(word(h)) && !asked.includes(word(h)) && !whoMay(may).includes(who) ? [`told ${who} ${what}`] : []))
beforeAll(async () => {
  h = await furnish()
  const { w } = h
  callers = { ...h.people, ...h.staff, stranger: null, nobody: await nobody(w, '9855577777'), hq: { ...h.hq, api: await w.as(h.hq.token, h.soc.id) }, away: h.hq }
  for (const who of PEOPLE) {
    const p = callers[who]
    if (!p || who === 'away') continue
    await p.api.me.subscribePush({ endpoint: `https://push.example/${who}`, p256dh: 'k', auth: 'a' })
    const { me } = await createContext(w.services, new Request('http://test', { headers: { authorization: `Bearer ${p.token}` } }))
    if (me) screens.set(who, { orgId: me.orgId, societyId: me.societyId, role: me.role, userId: me.userId, unitIds: me.unitIds, livesIn: me.lives.map((l) => l.unitId) })
  }
  w.platform.sendPush = async (to, message) => {
    phones.push({ who: to.endpoint.split('/').at(-1) as Who, text: JSON.stringify(message) })
    return 'sent'
  }
}, 120_000)

class Undo extends Error {}
/** Lets something happen and takes all of it back, so that every caller finds the society as it was. */
async function trial<T>(work: () => Promise<T>): Promise<T> {
  const { w } = h
  const real = w.db
  const { revealCodes } = w.platform
  let out!: T
  resetLimits()
  try {
    await real.transaction(async (tx) => {
      w.db = tx as unknown as Db
      out = await work()
      throw new Undo()
    })
  } catch (e) {
    if (!(e instanceof Undo)) throw e
  } finally {
    w.db = real
    w.platform.revealCodes = revealCodes
  }
  return out
}

/** `said` is all they were told, be it an answer or a no: a refusal can give things away too. */
interface Outcome {
  asked: string
  said: string
  refused: boolean
}
/** Asks as this person, and writes down what they were told. */
async function put({ name, ask }: Rule, me: Person | null): Promise<Outcome> {
  const input = await ask?.(h, me)
  const asked = JSON.stringify(input) ?? ''
  const [area, procedure] = name.split('.') as [string, string]
  const api = (me?.api ?? (await h.w.as(null))) as unknown as Record<string, Record<string, (input: unknown) => Promise<unknown>>>
  try {
    return { asked, said: JSON.stringify(await api[area]![procedure]!(input)) ?? '', refused: false }
  } catch (e) {
    return { asked, said: `${(e as { code?: string }).code}: ${(e as Error).message}`, refused: true }
  }
}
/** A plain no. Anything else, such as an error of ours, is not an answer. */
const isNo = (o: Outcome) => o.refused && /^(UNAUTHORIZED|FORBIDDEN|NOT_FOUND|BAD_REQUEST|CONFLICT):/.test(o.said)

describe('every procedure', () => {
  it('has a rule in the table', () => {
    // A new procedure has to say who may call it before this passes. See access.ts.
    expect(Object.keys(TABLE).sort()).toEqual([...NAMES].sort())
  })

  it.each(AREAS)('answers exactly those who may ask, and tells them nothing that is not theirs: %s', async (area) => {
    const wrong: string[] = []
    for (const rule of rulesOf(area))
      for (const who of PEOPLE) {
        const heard = listen()
        const out = await trial(() => put(rule, callers[who]))
        const may = rule.may.includes(who)
        if (may ? out.refused : !isNo(out)) wrong.push(`${rule.title}, ${who}: should be ${may ? 'answered' : 'refused'}, but ${out.refused ? `got "${out.said}"` : 'was answered'}`)
        wrong.push(...[slips({ who, text: out.said }, out.asked), ...heard().map((ear) => slips(ear))].flat().map((s) => `${rule.title}, ${who}: ${s}`))
        // Until the office says yes, the only news for somebody who says a flat is theirs is about that, or about their own call for help.
        if (who !== 'waiting' && rule.name !== 'people.decideRequest') wrong.push(...heard().flatMap((ear) => (ear.who === 'waiting' ? `${rule.title}, ${who}: told somebody who is not confirmed ${ear.text}` : [])))
      }
    expect(wrong).toEqual([])
  }, 120_000)

  it('keeps out every other society and every other builder', async () => {
    const { w } = h
    const nextDoor = await w.society('ZED')
    const neighbours = await staffOf(w, nextDoor.id, 'Next Door')
    const theirResident = await w.person('resident', nextDoor.id, { name: 'Resident Next Door', unitIds: [nextDoor.units[1]!.id] })
    const rivalOrg = newId('org')
    await w.db.insert(schema.orgs).values({ id: rivalOrg, name: 'Rival Homes' })
    const rivalSociety = await w.society('RIV', undefined, rivalOrg)
    const rivals = await staffOf(w, rivalSociety.id, 'Rival', rivalOrg)
    const rivalHq = await w.person('hq', null, { orgId: rivalOrg, name: 'Head Office Rival' })
    /** Whoever has the same job somewhere else, each of them asking for this society by name. */
    const asking = async (p: Person) => ({ ...p, api: await w.as(p.token, h.soc.id) })
    const like = async (who: Who): Promise<Person[]> =>
      who in neighbours ? [await asking(neighbours[who as keyof typeof neighbours]), rivals[who as keyof typeof rivals]] : who === 'hq' ? [await asking(rivalHq)] : who === 'away' ? [rivalHq] : who === 'tenant' ? [theirResident] : []

    const ids = [h.soc.id, ...[h.ids, h.old, h.rows, h.files].flatMap((o) => Object.values(o)).filter((v): v is string => typeof v === 'string' && v.includes('_')), ...Object.values(h.units).map((u) => u.id), ...[...Object.values(h.people), ...Object.values(h.staff)].map((p) => p.userId)]
    const ours = [...ids, 'Gulistan', 'GUL Greens', THEIRS, ...Object.values(h.people).flatMap((p) => [p.name, p.phone]), ...Object.values(h.staff).map((p) => p.phone)]
    const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTable))
    const mentionsUs = sql`t::text ~ ${ids.join('|')}`
    const contents = tables.map((t) => sql`(select coalesce(string_agg(t::text, '' order by t::text), '') from ${sql.identifier(getTableConfig(t).name)} t where ${'societyId' in getTableColumns(t) ? sql`society_id = ${h.soc.id}` : mentionsUs})`)
    /** Everything this society has on record, as one short text. Votes, comments and the like do not name a society, only what they belong to. */
    const record = async () => (await rows<{ record: string }>(w.db, sql`select md5(${sql.join(contents, sql` || `)}) as record`))[0]!.record

    const wrong: string[] = []
    for (const rule of AREAS.filter((a) => a !== 'auth').flatMap(rulesOf))
      for (const who of rule.may)
        for (const me of await like(who)) {
          const out = await trial(() => put(rule, me))
          const told = ours.filter((word) => out.said.includes(word) && !out.asked.includes(word))
          if (told.length) wrong.push(`${rule.title}, ${me.name}: was told ${told.slice(0, 3).join(', ')}`)
          if (out.refused && !isNo(out)) wrong.push(`${rule.title}, ${me.name}: ${out.said}`)
          // Answered although they named something of ours: then at least nothing may have happened to it.
          if (!out.refused && ids.some((id) => out.asked.includes(id)))
            await trial(async () => {
              // Setting the scene changes things here, so that comes first.
              const input = await rule.ask?.(h, me)
              const before = await record()
              await put({ ...rule, ask: () => input }, me)
              if ((await record()) !== before) wrong.push(`${rule.title}, ${me.name}: changed something here`)
            })
        }
    expect(wrong).toEqual([])
  }, 120_000)
})

describe('what just happened', () => {
  it('names a notice only to those who may open it', async () => {
    const told = async (who: Who) => (await callers[who]!.api.society.feed()).items.filter((i) => i.kind === 'notice').map((i) => i.link.split('/').at(-1))
    const { notice, staffNotice } = h.ids
    expect(await told('committee')).toEqual([notice])
    for (const who of ['supervisor', 'accountant'] as const) expect(await told(who), who).toEqual([staffNotice])
    for (const who of ['helpdesk', 'admin', 'hq'] as const) expect(await told(who), who).toEqual([staffNotice, notice])
  })
  it('does not tell the committee which neighbour complained', async () => {
    const api = callers.committee!.api.tickets
    for (const ticketId of [h.ids.ticket, h.ids.personal, h.old.ticket]) {
      const seen = JSON.stringify(await api.get({ ticketId }))
      for (const p of [h.people.tenant, h.people.before]) for (const word of [p.name, p.phone]) expect(seen).not.toContain(word)
      expect(JSON.parse(seen)).toMatchObject({ raisedBy: null, contact: null })
    }
    expect((await callers.helpdesk!.api.tickets.get({ ticketId: h.ids.ticket })).raisedBy).toBe('Kavya Tenant')
  })
})

describe('leave', () => {
  it('is known to the helpdesk, and the reason for it is not, before it is agreed or after', async () => {
    const { technician, admin, supervisor, helpdesk } = h.staff
    const seen = async (p: Person) => JSON.stringify([await p.api.team.staff(), await p.api.team.person({ id: technician.membershipId })])
    await trial(async () => {
      const { id } = await technician.api.team.askLeave({ fromDay: h.today, toDay: h.today, reason: 'A Kidneystone since last night' })
      expect(await seen(helpdesk)).not.toContain('Kidneystone')
      await admin.api.team.decideLeave({ leaveId: id, approve: true })
      // It is written down as the note for each day of the leave.
      expect(await seen(helpdesk)).not.toContain('Kidneystone')
      expect((await helpdesk.api.team.staff()).items.find((p) => p.userId === technician.userId)!.today).toMatchObject({ status: 'leave', note: '' })
      for (const who of [admin, supervisor]) expect(await seen(who)).toContain('A Kidneystone since last night')
    })
  })
})

describe('pictures and papers', () => {
  it('open for those who may see what they belong to, and for nobody else', async () => {
    const app = createApp(h.w.services)
    const wrong: string[] = []
    for (const [what, { id, may }] of Object.entries(PICTURES))
      for (const who of PEOPLE) {
        const me = callers[who]
        const { status } = await app.request(`/api/files/${id(h)}`, { headers: { ...(me && { authorization: `Bearer ${me.token}` }), ...(who === 'hq' && { 'x-society': h.soc.id }) } })
        const open = whoMay(may).includes(who)
        if (status !== (open ? 200 : who === 'stranger' || who === 'nobody' ? 401 : 404)) wrong.push(`${what}, ${who}: should be ${open ? 'open' : 'shut'}, got ${status}`)
      }
    expect(wrong).toEqual([])
  })
  it('cannot be hung on a licence to be read there', async () => {
    const { supervisor } = h.staff
    const licence = { id: h.ids.licence, title: 'Lift licence', expiresOn: h.today }
    expect(await message(supervisor.api.assets.saveLicence({ ...licence, fileId: h.files.ownersPaper }))).toBe('We could not find that scan. Please add it again.')
    // The admin may correct the licence with the supervisor's scan still on it.
    await h.staff.admin.api.assets.saveLicence({ ...licence, fileId: h.files.licence })
  })
})

describe('the live stream', () => {
  it('tells each person only what concerns them', async () => {
    const app = createApp(h.w.services)
    const heard = new Map<Who, LiveEvent[]>()
    const closing: (() => Promise<void>)[] = []
    for (const who of ['tenant', 'landlord', 'before', 'neighbour', 'waiting', 'guard', 'accountant'] as const) {
      const res = await app.request('http://test/api/live', { headers: { authorization: `Bearer ${callers[who]!.token}` } })
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
      const events: LiveEvent[] = []
      heard.set(who, events)
      closing.push(() => reader.cancel())
      void (async () => {
        for (;;) {
          const { value, done } = await reader.read()
          if (done) return
          for (const block of value.split('\n\n')) if (block.startsWith('data: ')) events.push(JSON.parse(block.slice(6)) as LiveEvent)
        }
      })()
    }
    const { guard, helpdesk, admin } = h.staff
    const [v] = await guard.api.gate.askFlat({ unitIds: [h.units.home.id], kind: 'guest', name: `${THEIRS} caller` })
    await h.people.tenant.api.gate.decide({ visitId: v!.id, answer: 'approve' })
    await helpdesk.api.helpers.checkIn({ code: h.ids.helperCode })
    await admin.api.community.publish({ kind: 'general', title: 'Water off at ten', body: 'For an hour' })
    await expect.poll(() => heard.get('neighbour')!.length).toBeGreaterThan(0)
    for (const close of closing) await close()

    const areas = (who: Who) => [...new Set(heard.get(who)!.flatMap((e) => e.touch))].sort()
    expect(heard.get('tenant')!.filter((e) => e.type === 'ring' || e.type === 'ring_end').map((e) => e.data?.name)).toEqual([`${THEIRS} caller`, `${THEIRS} caller`])
    expect(areas('guard')).toEqual(['community', 'gate', 'helpers', 'society'])
    // The owner who has let the flat hears of notices, and nothing of who comes to see the tenant.
    for (const who of ['landlord', 'before', 'neighbour'] as const) expect(areas(who), who).toEqual(['community', 'me', 'society'])
    for (const who of ['landlord', 'before', 'neighbour', 'accountant'] as const) expect(JSON.stringify(heard.get(who)), who).not.toContain(THEIRS)
    // Somebody the office has not confirmed is a stranger, and strangers do not listen in.
    expect(heard.get('waiting')).toEqual([])
    // Who else was told is not said to anybody.
    for (const [who, events] of heard) expect(events.filter((e) => 'to' in e), who).toEqual([])
  })
})

describe('the work that runs by itself', () => {
  it('tells nobody more than that either', async () => {
    const { w, staff, units } = h
    await staff.guard.api.gate.askFlat({ unitIds: [units.home.id], kind: 'guest', name: `${THEIRS} caller` })
    const heard = listen()
    const eventsBefore = w.events.length
    // Long enough for a ring nobody answers, a complaint that runs late, a parcel nobody fetches and a licence that runs out.
    const ran = new Set<string>()
    for (const ms of [2 * MINUTE, HOUR, 11 * HOUR, DAY, DAY, 7 * DAY, 30 * DAY]) {
      w.later(ms)
      for (const job of await runDueJobs(w.services, allJobs)) ran.add(job)
    }
    expect([...ran].sort()).toEqual(allJobs.map((job) => job.name).sort())
    const told = heard()
    // The guard hears that a call for help is over.
    expect(new Set(told.map((ear) => ear.who))).toEqual(new Set(['tenant', 'guard', 'supervisor', 'helpdesk', 'admin', 'hq']))
    expect(told.flatMap((ear) => slips(ear))).toEqual([])
    const gate = w.events.slice(eventsBefore).filter((e) => e.touch.includes('gate'))
    expect(gate.length).toBeGreaterThan(0)
    expect(gate.filter((e) => receives(e, screens.get('landlord')!))).toEqual([])
  }, 60_000)
})
