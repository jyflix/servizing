import { and, eq, exists, inArray, isNull, ne, not, or, sql, type AnyColumn } from 'drizzle-orm'
import { newId } from '@shared/ids'
import type { Area, LiveEvent } from '@shared/live'
import { messages, type MessageKind, type MessageParams } from '@shared/messages'
import type { Role } from '@shared/roles'
import type { MutableTopic } from '@shared/settings'
import { schema, type Db } from '../db/client'
import type { Services } from './context'

export interface Audience {
  /** By name. With a society, only those who still belong to it: whoever has left hears nothing more of what goes on there. */
  userIds?: string[]
  /** With `userIds`: even somebody who does not belong, because this is what they are told about that. */
  evenGone?: boolean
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
  /** In-app path to open. */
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

/** Of these people, the ones who still have a role in this society or at head office. */
async function stillHere(db: Db, orgId: string, societyId: string, userIds: string[]): Promise<string[]> {
  const { memberships: m } = schema
  const found = await db.select({ userId: m.userId }).from(m).where(and(inArray(m.userId, userIds), eq(m.orgId, orgId), eq(m.status, 'active'), or(eq(m.societyId, societyId), isNull(m.societyId))))
  return found.map((x) => x.userId)
}

/** Whether a tenant lives in this flat. */
export const isLet = (unitId: AnyColumn) => sql<boolean>`exists (select 1 from residents tenant where tenant.unit_id = ${unitId} and tenant.status = 'active' and tenant.lives_here and tenant.relation = 'tenant')`

/** Everyone the audience describes, once each. */
export async function findRecipients(db: Db, orgId: string, societyId: string | null, to: Audience): Promise<string[]> {
  const named = to.userIds ?? []
  const ids = new Set(named.length && societyId && !to.evenGone ? await stillHere(db, orgId, societyId, named) : named)
  if (to.roles?.length) {
    // Anybody can sign up and say which flat is theirs. Until the office agrees, what is said to residents is not for them.
    const confirmed = db
      .select({ one: sql`1` })
      .from(schema.residents)
      .where(and(eq(schema.residents.userId, schema.memberships.userId), eq(schema.residents.societyId, schema.memberships.societyId), eq(schema.residents.status, 'active')))
    const found = await db
      .select({ userId: schema.memberships.userId })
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
    for (const r of found) ids.add(r.userId)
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
    for (const r of found) if (r.userId) ids.add(r.userId)
  }
  for (const id of [to.except ?? []].flat()) ids.delete(id)
  return [...ids]
}

/** Writes the inbox, tells open screens, and pushes to phones. Never throws: a failed push must not undo the work it reports. */
export async function notify<K extends MessageKind>(services: Services, input: NotifyInput<K>): Promise<number> {
  try {
    const { db, bus, platform } = services
    const ids = await findRecipients(db, input.orgId, input.societyId, input.to)
    if (!ids.length) return 0
    const people = await db.select({ id: schema.users.id, lang: schema.users.lang, prefs: schema.users.prefs }).from(schema.users).where(inArray(schema.users.id, ids))
    const listening = people.filter((p) => !input.topic || !p.prefs?.muted.includes(input.topic))
    if (!listening.length) return 0
    // The signature of each builder is checked where notify() is called; here they are all the same shape.
    const build = messages[input.kind] as (p: unknown) => ReturnType<(typeof messages)['notice']>
    const text = build(input.params)

    if (!input.transient) {
      const items = listening.map((p) => ({
        id: newId('ntf'),
        userId: p.id,
        societyId: input.societyId,
        kind: input.kind as string,
        title: text[p.lang].title,
        body: text[p.lang].body,
        link: input.link,
        data: input.data ?? null,
        createdAt: platform.now(),
      }))
      for (let i = 0; i < items.length; i += 500) await db.insert(schema.notifications).values(items.slice(i, i + 500))
      bus.publish({
        type: 'notify',
        orgId: input.orgId,
        societyId: null,
        touch: ['me'],
        to: { userIds: listening.map((p) => p.id) },
        data: { kind: input.kind, title: text.en.title, body: text.en.body, titleHi: text.hi.title, bodyHi: text.hi.body, link: input.link },
      })
    }

    if (platform.sendPush) {
      const push = platform.sendPush
      const subs = await db.select().from(schema.pushSubscriptions).where(inArray(schema.pushSubscriptions.userId, listening.map((p) => p.id)))
      const langOf = new Map(listening.map((p) => [p.id, p.lang]))
      // Not awaited by the caller's transaction: phones can take seconds to answer.
      void Promise.allSettled(
        subs.map(async (s) => {
          const lang = langOf.get(s.userId) ?? 'en'
          const result = await push(
            s,
            { ...text[lang], lang, link: input.link, kind: input.kind, tag: input.tag, data: input.data },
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
