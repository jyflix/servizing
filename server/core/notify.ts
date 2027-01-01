import { and, arrayContains, eq, exists, inArray, isNull, like, ne, not, or, sql, type AnyColumn, type SQL } from 'drizzle-orm'
import { newId } from '@shared/ids'
import { withHats } from '@shared/links'
import type { Area, LiveEvent } from '@shared/live'
import { messages, type MessageKind, type MessageParams } from '@shared/messages'
import { roleInfo, type Role } from '@shared/roles'
import type { MutableTopic } from '@shared/settings'
import { schema, type Db } from '../db/client'
import type { Services } from './context'

export interface Audience {
  /** By name. With a society, only those who still belong to it: whoever has left hears nothing more of what goes on there. */
  userIds?: string[]
  /** With `userIds`: even somebody who does not belong, because this is what they are told about that. */
  evenGone?: boolean
  /** By name, for the work they do there. Somebody who also lives there opens it in the role they work in. */
  staffIds?: string[]
  /** By name, as the residents they are there. Somebody who also works there opens it on the pages of their flat. */
  residentIds?: string[]
  /** Active members with these roles in the society: of the residents, those the office has confirmed. `hq` reaches head office. */
  roles?: Role[]
  /** Adults linked to these flats who have the app. */
  unitIds?: string[]
  /** With `unitIds`: only those who live there, not an owner who has let the flat. Use it for anything about the gate. */
  livingThere?: boolean
  /** With `unitIds`: those who live there, and their own people elsewhere. Once the flat is let, its owner is not one of them. */
  household?: boolean
  /** Usually the person who caused it: they already know. */
  except?: string | readonly string[]
}

export interface NotifyInput<K extends MessageKind> {
  orgId: string
  societyId: string | null
  to: Audience
  kind: K
  params: MessageParams<K>
  /** In-app path to open, without the role unless it is for one alone. Head office is led to the same page inside the society. */
  link: string
  /** Leave out for messages nobody may silence. */
  topic?: MutableTopic
  /** Rings through do-not-disturb where the device allows it. */
  urgent?: boolean
  ttlSeconds?: number
  tag?: string
  data?: Record<string, unknown>
  /** Skip the inbox: for things that are only true for a minute, such as a ringing gate. */
  transient?: boolean
}

/** As what somebody was found. Of several roles it is this one that the message is for. */
type As = Role | 'named' | 'staff'

/** Of these people, the ones who still have a role in this society or at head office: any, one they work in, or that of a resident. */
async function stillHere(db: Db, orgId: string, societyId: string, userIds: string[], as: As): Promise<string[]> {
  const { memberships: m } = schema
  const found = await db
    .select({ userId: m.userId })
    .from(m)
    .where(and(inArray(m.userId, userIds), eq(m.orgId, orgId), eq(m.status, 'active'), or(eq(m.societyId, societyId), isNull(m.societyId)), as === 'named' ? undefined : as === 'staff' ? ne(m.role, 'resident') : eq(m.role, as)))
  return found.map((x) => x.userId)
}

/** Whether a tenant lives in this flat. */
export const isLet = (unitId: AnyColumn) => sql<boolean>`exists (select 1 from residents tenant where tenant.unit_id = ${unitId} and tenant.status = 'active' and tenant.lives_here and tenant.relation = 'tenant')`

/** Everyone the audience describes, once each. */
export const findRecipients = async (db: Db, orgId: string, societyId: string | null, to: Audience): Promise<string[]> => [...(await find(db, orgId, societyId, to)).keys()]
async function find(db: Db, orgId: string, societyId: string | null, to: Audience): Promise<Map<string, Set<As>>> {
  const all = new Map<string, Set<As>>()
  const add = (userId: string, as: As) => void all.set(userId, (all.get(userId) ?? new Set()).add(as))
  for (const [as, ids] of [['named', to.userIds ?? []], ['staff', to.staffIds ?? []], ['resident', to.residentIds ?? []]] as const)
    if (ids.length) for (const id of societyId && !to.evenGone ? await stillHere(db, orgId, societyId, ids, as) : ids) add(id, as)
  if (to.roles?.length) {
    // Anybody can sign up and say which flat is theirs. Until the office agrees, what is said to residents is not for them.
    const confirmed = db
      .select({ one: sql`1` })
      .from(schema.residents)
      .where(and(eq(schema.residents.userId, schema.memberships.userId), eq(schema.residents.societyId, schema.memberships.societyId), eq(schema.residents.status, 'active')))
    const found = await db
      .select({ userId: schema.memberships.userId, role: schema.memberships.role })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.orgId, orgId),
          inArray(schema.memberships.role, to.roles),
          eq(schema.memberships.status, 'active'),
          or(ne(schema.memberships.role, 'resident'), exists(confirmed)),
          societyId ? or(eq(schema.memberships.societyId, societyId), isNull(schema.memberships.societyId)) : undefined,
        ),
      )
    for (const r of found) add(r.userId, r.role)
  }
  if (to.unitIds?.length) {
    const found = await db
      .select({ userId: schema.residents.userId })
      .from(schema.residents)
      .where(
        and(
          inArray(schema.residents.unitId, to.unitIds),
          eq(schema.residents.status, 'active'),
          eq(schema.residents.child, false),
          to.livingThere ? eq(schema.residents.livesHere, true) : undefined,
          to.household ? or(eq(schema.residents.livesHere, true), not(isLet(schema.residents.unitId))) : undefined,
        ),
      )
    for (const r of found) if (r.userId) add(r.userId, 'resident')
  }
  for (const id of [to.except ?? []].flat()) all.delete(id)
  return all
}

/** Where each of them opens the message, and in which of their roles. */
async function linksFor(db: Db, { orgId, societyId, link }: { orgId: string; societyId: string | null; link: string }, found: Map<string, Set<As>>) {
  const { memberships: m } = schema
  const rows = await db.select({ id: m.id, userId: m.userId, orgId: m.orgId, societyId: m.societyId, role: m.role }).from(m).where(and(inArray(m.userId, [...found.keys()]), eq(m.status, 'active'))).orderBy(m.createdAt)
  const of = new Map<string, typeof rows>()
  for (const r of rows) of.set(r.userId, [...(of.get(r.userId) ?? []), r])
  // A page that only one role has says by itself whose it is.
  const only = (Object.keys(roleInfo) as Role[]).find((role) => roleInfo[role].home === `/${link.split(/[/?]/)[1]}`)
  return (userId: string) => {
    const as = found.get(userId)!
    const all = of.get(userId) ?? []
    const theirs = all.filter((h) => h.orgId === orgId && (only ? h.role === only : as.has(h.role) || as.has('named') || (as.has('staff') && h.role !== 'resident')))
    const inside = theirs.filter((h) => h.societyId === societyId)
    const hats = inside.length ? inside : theirs.filter((h) => h.societyId === null)
    return {
      link: !only && societyId && hats[0]?.role === 'hq' ? `${roleInfo.hq.home}/society/${societyId}${link}` : link,
      hats: hats.map((h) => h.id),
      several: all.length > 1,
    }
  }
}

/** That they have a new role, or a flat. A sign-in for one role would otherwise never say so. */
const NEW_ROLE: readonly MessageKind[] = ['role_added', 'resident_approved']
/** What is for the person, on whatever phone they are: a new role, and every emergency. */
const forThePerson = (kind: MessageKind): boolean => NEW_ROLE.includes(kind) || kind.startsWith('sos')
/** What a sign-in from a joining link shows of somebody's messages. It is for one role, so what is for another one stays out of it. */
export const inOneRole = (membershipId: string | null): SQL =>
  or(sql`cardinality(${schema.notifications.hats}) = 0`, arrayContains(schema.notifications.hats, [membershipId ?? '-']), inArray(schema.notifications.kind, [...NEW_ROLE]), like(schema.notifications.kind, 'sos%'))!

/** Writes the inbox, tells open screens, and pushes to phones. Never throws: a failed push must not undo the work it reports. */
export async function notify<K extends MessageKind>(services: Services, input: NotifyInput<K>): Promise<number> {
  try {
    const { db, bus, platform } = services
    const found = await find(db, input.orgId, input.societyId, input.to)
    if (!found.size) return 0
    const people = await db.select({ id: schema.users.id, lang: schema.users.lang, prefs: schema.users.prefs }).from(schema.users).where(inArray(schema.users.id, [...found.keys()]))
    const listening = people.filter((p) => !input.topic || !p.prefs?.muted.includes(input.topic))
    if (!listening.length) return 0
    // The signature of each builder is checked where notify() is called; here they are all the same shape.
    const build = messages[input.kind] as (p: unknown) => ReturnType<(typeof messages)['notice']>
    const text = build(input.params)
    const linkOf = await linksFor(db, input, found)

    if (!input.transient) {
      const items = listening.map((p) => {
        const { link, hats } = linkOf(p.id)
        return { id: newId('ntf'), userId: p.id, societyId: input.societyId, kind: input.kind as string, title: text[p.lang].title, body: text[p.lang].body, link, hats, data: input.data ?? null, createdAt: platform.now() }
      })
      for (let i = 0; i < items.length; i += 500) await db.insert(schema.notifications).values(items.slice(i, i + 500))
      bus.publish({
        type: 'notify',
        orgId: input.orgId,
        societyId: null,
        touch: ['me'],
        // What belongs to none of their roles, or to all they are, is for them as a person.
        to: { userIds: listening.map((p) => p.id), hats: items.flatMap((i) => (i.hats.length && !forThePerson(input.kind) ? i.hats : [i.userId])) },
        data: { kind: input.kind, title: text.en.title, body: text.en.body, titleHi: text.hi.title, bodyHi: text.hi.body, link: input.link },
      })
    }

    if (platform.sendPush) {
      const push = platform.sendPush
      const { pushSubscriptions: subscribed, sessions } = schema
      const phones = await db
        .select({ phone: subscribed, viaLink: sessions.viaLink, only: sessions.membershipId })
        .from(subscribed)
        .leftJoin(sessions, eq(sessions.id, subscribed.sessionId))
        .where(inArray(subscribed.userId, listening.map((p) => p.id)))
      const subs = phones.filter((p) => {
        const { hats } = linkOf(p.phone.userId)
        return !p.viaLink || !hats.length || forThePerson(input.kind) || (p.only !== null && hats.includes(p.only))
      }).map((p) => p.phone)
      const langOf = new Map(listening.map((p) => [p.id, p.lang]))
      // Not awaited by the caller's transaction: phones can take seconds to answer.
      void Promise.allSettled(
        subs.map(async (s) => {
          const lang = langOf.get(s.userId) ?? 'en'
          const { link, hats, several } = linkOf(s.userId)
          const result = await push(
            s,
            { ...text[lang], lang, link: several ? withHats(link, hats) : link, kind: input.kind, tag: input.tag, data: input.data },
            { urgent: input.urgent ?? false, ttlSeconds: input.ttlSeconds ?? 86_400 },
          )
          if (result === 'gone') await db.delete(schema.pushSubscriptions).where(eq(schema.pushSubscriptions.id, s.id))
        }),
      )
    }
    return listening.length
  } catch (error) {
    console.error('notify failed', input.kind, error)
    return 0
  }
}

/** Marks areas stale on every screen that can see them. */
export function touch(services: Services, orgId: string, societyId: string | null, areas: Area[], to?: LiveEvent['to']): void {
  services.bus.publish({ type: 'refresh', orgId, societyId, touch: areas, to })
}
