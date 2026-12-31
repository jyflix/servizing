import { and, eq } from 'drizzle-orm'
import { expect } from 'vitest'
import { newId } from '@shared/ids'
import { istDay } from '@shared/time'
import { schema, type Db } from '../db/client'
import { message, World } from '../test/harness'

/** People and shortcuts shared by the complaint tests. `setUp` makes a new society before each test, and everything here reads from it. */
export type Person = Awaited<ReturnType<World['person']>>
type Raise = Parameters<Person['api']['tickets']['raise']>[0]
type Act = Parameters<Person['api']['tickets']['act']>[0]

export let w: World
export let soc: Awaited<ReturnType<World['society']>>
/** Lives in A-101. */
export let meera: Person
export let ramesh: Person
export let priya: Person
export let raju: Person

export async function setUp(): Promise<void> {
  w = await World.create()
  soc = await w.society()
  meera = await w.person('resident', soc.id, { name: 'Meera Rao', unitIds: [soc.units[0]!.id] })
  ramesh = await w.person('supervisor', soc.id, { name: 'Ramesh Yadav' })
  priya = await w.person('helpdesk', soc.id, { name: 'Priya Nair' })
  raju = await w.person('technician', soc.id, { name: 'Raju Kumar', skills: ['plumber'] })
  w.events.length = 0
}

/** What the app would have written down since about a complaint that a test puts into its table by hand: that it ran late, waited, was fixed or called off. */
export async function writeStory(db: Db, t: typeof schema.tickets.$inferInsert, now: Date): Promise<void> {
  const due = new Date(t.resolveBy.getTime() + (t.heldMs ?? 0))
  const steps: Pick<typeof schema.ticketEvents.$inferInsert, 'kind' | 'data' | 'createdAt'>[] = []
  if (due < (t.resolvedAt ?? t.heldAt ?? now)) steps.push({ kind: 'escalated', data: { level: 2 }, createdAt: due })
  if (t.heldAt) steps.push({ kind: 'held', createdAt: t.heldAt })
  if (t.resolvedAt) steps.push({ kind: 'resolved', createdAt: t.resolvedAt })
  if (t.status === 'cancelled') steps.push({ kind: 'cancelled', createdAt: t.updatedAt })
  if (steps.length) await db.insert(schema.ticketEvents).values(steps.map((s) => ({ id: newId('evt'), ticketId: t.id, actorRole: 'system' as const, ...s })))
}

/** Owns A-101 but has let it to Meera, so belongs to the flat without living there. */
export const landlord = async (): Promise<Person> => {
  const who = await w.person('resident', soc.id, { name: 'Suresh Rao', unitIds: [soc.units[0]!.id] })
  await w.db.update(schema.residents).set({ livesHere: false }).where(eq(schema.residents.userId, who.userId))
  return who
}

export const raise = (over: Partial<Raise> = {}, who = meera) => who.api.tickets.raise({ category: 'plumbing', sub: 'leak', unitId: soc.units[0]!.id, ...over })
/** A shared-area complaint has a place and no flat. */
export const raiseCommon = (over: Partial<Raise> = {}, who = meera) => who.api.tickets.raise({ category: 'lift', sub: 'noise', place: 'Tower A lobby', ...over })
export const photo = async (who: Person, kind: 'ticket' | 'visitor' = 'ticket'): Promise<string> => {
  const id = newId('fil')
  await w.db.insert(schema.files).values({ id, orgId: w.orgId, societyId: soc.id, ownerId: who.userId, kind, mime: 'image/jpeg', size: 3, bytes: new Uint8Array([1, 2, 3]) })
  return id
}
export const onDuty = (who: Person, over: Partial<typeof schema.attendance.$inferInsert> = {}) =>
  w.db.insert(schema.attendance).values({ id: newId('att'), societyId: soc.id, userId: who.userId, day: istDay(w.clock), inAt: w.clock, status: 'present', ...over })
export const act = (who: Person, ticketId: string, action: Act['action'], over: Partial<Act> = {}) => who.api.tickets.act({ ticketId, action, ...over })
export const give = (ticketId: string, who = raju) => ramesh.api.tickets.assign({ ticketId, userId: who.userId })
export const start = async (ticketId: string, who = raju) => {
  await give(ticketId, who)
  return act(who, ticketId, 'start')
}
export const finish = async (ticketId: string, who = raju) => {
  await start(ticketId, who)
  return act(who, ticketId, 'resolve', { note: 'Changed the washer', photoIds: [await photo(who)] })
}

/**
 * Lets `other` finish after the next caller has looked but before they change anything: the exact moment a race is lost.
 * PGlite runs calls one after another, so two calls started together would never really collide in this suite.
 */
export const meanwhile = (other: () => Promise<unknown>): void => {
  const real = w.db.transaction.bind(w.db)
  w.db.transaction = (async (...args: Parameters<typeof real>) => {
    Reflect.deleteProperty(w.db, 'transaction')
    await other()
    return real(...args)
  }) as typeof real
}
export const TOO_LATE = 'Someone else has just changed this complaint. Please look again.'

/** Every one of these is refused, with the same words. */
export const refusesAll = async (words: string, calls: (() => Promise<unknown>)[]): Promise<void> => {
  for (const call of calls) expect(await message(call()), call.toString()).toBe(words)
}

const { notifications, auditLog } = schema
export const inbox = (who: Person) =>
  w.db.select({ kind: notifications.kind, title: notifications.title, body: notifications.body, link: notifications.link }).from(notifications).where(eq(notifications.userId, who.userId)).orderBy(notifications.createdAt, notifications.id)
export const kinds = async (who: Person): Promise<string[]> => (await inbox(who)).map((n) => n.kind)
export const audits = async (action: string): Promise<string[]> => (await w.db.select({ summary: auditLog.summary }).from(auditLog).where(and(eq(auditLog.orgId, w.orgId), eq(auditLog.action, action)))).map((a) => a.summary)
