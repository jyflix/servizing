import { and, desc, eq, gt, inArray, isNull, lt, ne, notInArray, sql } from 'drizzle-orm'
import { z } from 'zod'
import { deviceOf } from '@shared/devices'
import * as f from '@shared/forms'
import { newId } from '@shared/ids'
import { withHats } from '@shared/links'
import { say } from '@shared/say'
import { MUTABLE_TOPICS } from '@shared/settings'
import { limit } from '../core/limit'
import { inOneRole, touch } from '../core/notify'
import { staysInOne } from '../core/session'
import { conflict, forbid, refuse, router, signedIn, type SignedIn } from '../core/trpc'
import { schema } from '../db/client'

const { users, memberships, societies, orgs, residents, units, towers, notifications, pushSubscriptions, sessions, files } = schema

/** More than anybody carries. Every alert goes to all of them, so without an end one person could make the server send thousands. The latest stay. */
const MOST_PHONES = 10

/** This person's messages, as far as this sign-in goes. */
const myMessages = (ctx: SignedIn) => and(eq(notifications.userId, ctx.user.id), ctx.viaLink ? inOneRole(ctx.member?.id ?? null) : undefined)

export const meRouter = router({
  /** Everything the shell needs: who you are, which hats you have, and which one is on. */
  get: signedIn.query(async ({ ctx }) => {
    const { db, user, member, society } = ctx
    const hats = await db
      .select({
        id: memberships.id,
        role: memberships.role,
        title: memberships.title,
        committee: memberships.committee,
        societyId: memberships.societyId,
        society: societies.name,
        city: societies.city,
        tree: societies.tree,
        org: orgs.name,
      })
      .from(memberships)
      .innerJoin(orgs, eq(orgs.id, memberships.orgId))
      .leftJoin(societies, eq(societies.id, memberships.societyId))
      .where(and(eq(memberships.userId, user.id), eq(memberships.status, 'active')))
      .orderBy(memberships.createdAt)
    const homes =
      member?.role === 'resident' && member.societyId
        ? await db
            .select({
              residentId: residents.id, unitId: units.id, label: units.label, tower: towers.name, floor: units.floor, place: units.place, perFloor: towers.perFloor, floors: towers.floors,
              relation: residents.relation, status: residents.status, livesHere: residents.livesHere, senior: residents.senior, layout: units.layout, areaSqft: units.areaSqft,
            })
            .from(residents)
            .innerJoin(units, eq(units.id, residents.unitId))
            .innerJoin(towers, eq(towers.id, units.towerId))
            .where(and(eq(residents.userId, user.id), eq(residents.societyId, member.societyId), inArray(residents.status, ['active', 'pending'])))
            .orderBy(residents.createdAt)
        : []
    const [unread] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(notifications).where(and(myMessages(ctx), isNull(notifications.readAt)))
    const [device] = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id)).limit(1)
    return {
      user: { id: user.id, name: user.name, phone: user.phone, email: user.email, lang: user.lang, largeText: user.largeText, photoId: user.photoId, hasPin: Boolean(user.pinHash), muted: user.prefs?.muted ?? [] },
      hats,
      /** They came with a joining link, which is for the one role that is on. */
      viaLink: ctx.viaLink,
      active: member ? { id: member.id, role: member.role, title: member.title, committee: member.committee, skills: member.skills, shift: member.shift, post: member.post } : null,
      society: society
        ? {
            id: society.id, name: society.name, code: society.code, city: society.city, kind: society.kind, tree: society.tree, status: society.status,
            // With the society's own deadlines, so that what a form promises before it is sent is what the server will promise.
            helpdesk: { phone: society.settings.helpdesk.phone, hours: society.settings.helpdesk.hours, sla: society.settings.helpdesk.sla },
            gatePhone: society.settings.gate.phone, gates: society.settings.gate.gates, emergency: society.settings.emergency, features: society.settings.features, site: society.settings.site,
          }
        : null,
      homes,
      /** A resident whose flats are all still waiting for the office. */
      waiting: member?.role === 'resident' && homes.length > 0 && homes.every((h) => h.status === 'pending'),
      /** A child with a phone of its own sees the flat, and does not answer for it. */
      child: ctx.me?.child ?? false,
      unread: unread?.n ?? 0,
      pushOn: Boolean(device),
    }
  }),

  switchTo: signedIn.input(z.object({ membershipId: f.id })).mutation(async ({ ctx, input }) => {
    const [m] = await ctx.db.select().from(memberships).where(and(eq(memberships.id, input.membershipId), eq(memberships.userId, ctx.user.id), eq(memberships.status, 'active')))
    if (!m) throw forbid('You no longer have that role.', 'यह भूमिका अब आपके पास नहीं है।')
    if (ctx.viaLink && m.id !== ctx.member?.id) throw forbid(...staysInOne(ctx))
    await ctx.db.update(sessions).set({ membershipId: m.id }).where(eq(sessions.id, ctx.sessionId))
    // The other tabs share this session, so they change with it, and stop hearing what was meant for the role before.
    touch(ctx, ctx.me?.orgId ?? m.orgId, null, ['me'], { userIds: [ctx.user.id] })
    return { role: m.role }
  }),

  /** Where else this person is signed in, the one used last first, so that a lost phone can be told from the one at home. */
  otherDevices: signedIn.query(async ({ ctx }) => {
    // In the demo everybody who tries it is the same handful of people, and nobody should be able to put the others out.
    if (ctx.platform.demo) return []
    const others = await ctx.db
      .select({ userAgent: sessions.userAgent, lastSeenAt: sessions.lastSeenAt })
      .from(sessions)
      .where(and(eq(sessions.userId, ctx.user.id), ne(sessions.id, ctx.sessionId), gt(sessions.expiresAt, ctx.platform.now())))
      .orderBy(desc(sessions.lastSeenAt))
      .limit(20)
    return others.map((s) => ({ device: deviceOf(s.userAgent), lastSeenAt: s.lastSeenAt }))
  }),
  /** For a phone that was lost or sold: every other device is out at once, and rings for the gate no more. This one stays, with its alerts. */
  signOutOthers: signedIn.input(z.object({ endpoint: z.string().max(1000).nullable() })).mutation(async ({ ctx, input }) => {
    if (ctx.platform.demo) return { signedOut: 0 }
    const mine = eq(pushSubscriptions.userId, ctx.user.id)
    await ctx.db.delete(pushSubscriptions).where(input.endpoint ? and(mine, ne(pushSubscriptions.endpoint, input.endpoint)) : mine)
    const gone = await ctx.db.delete(sessions).where(and(eq(sessions.userId, ctx.user.id), ne(sessions.id, ctx.sessionId))).returning({ id: sessions.id })
    if (ctx.me) touch(ctx, ctx.me.orgId, null, ['me'], { userIds: [ctx.user.id] })
    return { signedOut: gone.length }
  }),

  update: signedIn
    .input(z.object({ name: f.personName.optional(), email: z.union([z.literal(''), z.email(say('Check the email address.', 'ईमेल फिर से देखें।')).max(120, say('Keep the email address under 120 characters.', 'ईमेल 120 अक्षरों से छोटा रखें।'))]).optional(), lang: z.enum(['en', 'hi']).optional(), largeText: z.boolean().optional(), photoId: f.id.nullable().optional(), muted: z.array(z.enum(MUTABLE_TOPICS)).max(MUTABLE_TOPICS.length).optional() }))
    .mutation(async ({ ctx, input }) => {
      const { muted, email, ...rest } = input
      if (rest.photoId) {
        const [mine] = await ctx.db.select({ id: files.id }).from(files).where(and(eq(files.id, rest.photoId), eq(files.ownerId, ctx.user.id), eq(files.kind, 'avatar')))
        if (!mine) throw refuse('That photo did not upload properly. Please add it again.', 'फ़ोटो ठीक से नहीं पहुंची। दोबारा जोड़ें।')
      }
      await ctx.db
        .update(users)
        .set({ ...rest, ...(email === undefined ? {} : { email: email || null }), ...(muted ? { prefs: { muted } } : {}) })
        .where(eq(users.id, ctx.user.id))
      return { ok: true }
    }),

  notifications: signedIn.input(z.object({ before: z.date().optional() })).query(async ({ ctx, input }) => {
    const found = await ctx.db
      .select()
      .from(notifications)
      .where(and(myMessages(ctx), input.before ? lt(notifications.createdAt, input.before) : undefined))
      .orderBy(desc(notifications.createdAt))
      .limit(40)
    const roles = await ctx.db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, ctx.user.id), eq(memberships.status, 'active'))).limit(2)
    return { items: found.map(({ hats, ...n }) => ({ ...n, link: roles.length > 1 && n.link ? withHats(n.link, hats) : n.link })), more: found.length === 40 }
  }),
  markRead: signedIn.input(z.object({ ids: z.array(f.id).max(200).optional() })).mutation(async ({ ctx, input }) => {
    await ctx.db
      .update(notifications)
      .set({ readAt: ctx.platform.now() })
      .where(and(myMessages(ctx), isNull(notifications.readAt), input.ids ? inArray(notifications.id, input.ids.length ? input.ids : ['-']) : undefined))
    return { ok: true }
  }),

  subscribePush: signedIn.input(z.object({ endpoint: z.url().max(1000), p256dh: z.string().max(200), auth: z.string().max(100) })).mutation(async ({ ctx, input }) => {
    if (!input.endpoint.startsWith('https://')) throw refuse('This browser gave an address we cannot use.', 'इस ब्राउज़र पर अलर्ट चालू नहीं हो सकते।')
    const createdAt = ctx.platform.now()
    await ctx.db
      .insert(pushSubscriptions)
      .values({ id: newId('psh'), userId: ctx.user.id, sessionId: ctx.sessionId, ...input, createdAt })
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: ctx.user.id, sessionId: ctx.sessionId, p256dh: input.p256dh, auth: input.auth, createdAt } })
    const latest = ctx.db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, ctx.user.id)).orderBy(desc(pushSubscriptions.createdAt), desc(pushSubscriptions.id)).limit(MOST_PHONES)
    await ctx.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, ctx.user.id), notInArray(pushSubscriptions.id, latest)))
    return { ok: true }
  }),
  unsubscribePush: signedIn.input(z.object({ endpoint: z.string().max(1000) })).mutation(async ({ ctx, input }) => {
    await ctx.db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, input.endpoint), eq(pushSubscriptions.userId, ctx.user.id)))
    return { ok: true }
  }),
  /** "Test my gate alert": rings this person's own phones and nobody else's. */
  testAlert: signedIn.mutation(async ({ ctx }) => {
    if (!ctx.platform.sendPush) throw conflict('Phone alerts are not set up on this server yet.', 'इस सर्वर पर फ़ोन के अलर्ट अभी चालू नहीं हैं।')
    limit(`test-alert:${ctx.user.id}`, 10, 3600, 'That is enough testing for now. Try again in an hour.', 'अभी के लिए इतनी जांच काफ़ी है। एक घंटे बाद फिर करें।')
    const subs = await ctx.db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, ctx.user.id))
    if (!subs.length) throw refuse('Alerts are off on this phone. Turn them on first.', 'इस फ़ोन पर अलर्ट बंद हैं। पहले उन्हें चालू करें।')
    const results = await Promise.all(
      subs.map((s) => ctx.platform.sendPush!(s, { title: ctx.t('Test: someone is at the gate', 'जांच: गेट पर कोई है'), body: ctx.t('If you can see this, gate alerts reach you.', 'यह दिख रहा है तो गेट के अलर्ट आप तक पहुंचते हैं।'), link: '/', kind: 'test', tag: 'test' }, { urgent: true, ttlSeconds: 60 })),
    )
    return { reached: results.filter((r) => r === 'sent').length, devices: subs.length }
  }),
})
