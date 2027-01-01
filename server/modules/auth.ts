import { and, desc, eq, gt, ilike, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { z } from 'zod'
import { brand } from '@shared/brand'
import { flatFinder, orList } from '@shared/flats'
import * as f from '@shared/forms'
import { maskPhone } from '@shared/forms'
import { newId, numericCode, sha256 } from '@shared/ids'
import { personaById } from '@shared/personas'
import { roleInfo } from '@shared/roles'
import { say, type Pair } from '@shared/say'
import { DAY, MINUTE } from '@shared/time'
import { endLinks } from '../core/invites'
import { isFull, limit, TOO_MANY } from '../core/limit'
import { notify, touch } from '../core/notify'
import { checkPin, hashPin, isEasyPin } from '../core/pin'
import { canSendCodes } from '../core/platform'
import { tooMany } from '../core/refuse'
import { activeRoles, endCookie, otherRoles, runsAll, signOutEverywhere, startSession, staysInOne } from '../core/session'
import type { Ctx } from '../core/context'
import { conflict, forbid, notFound, open, refuse, router, signedIn } from '../core/trpc'
import { schema } from '../db/client'

const { users, loginCodes, memberships, societies, orgs, invites, sessions, residents, units, towers, pushSubscriptions } = schema
const CODE_MINUTES = 10
const CODES_PER_HOUR = 6
const TRIES_PER_CODE = 5
/** Four digits are only ten thousand guesses, so somebody who keeps guessing is stopped for the day. */
const WRONG_PINS_A_DAY = 25
const EASY_PIN: Pair = ['Choose a PIN that is harder to guess. Years, pairs and digits in a row are what people try first.', 'थोड़ा मुश्किल PIN चुनें। जन्म का साल, 1122 या 1234 जैसे PIN लोग सबसे पहले आज़माते हैं।']

/** Sends a six-digit code to a number. Shows it on screen instead only in the demo and while developing. */
async function sendCode({ db, platform }: Ctx, phone: string): Promise<{ sent: boolean; shown: string | null }> {
  const now = platform.now()
  const code = numericCode(6)
  const codeHash = await sha256(`${phone}:${code}`)
  const made = await db.transaction(async (tx) => {
    // One at a time for each number: thirty asked for in the same moment would otherwise all find room for one more.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`code:${phone}`}, 0))`)
    const [recent] = await tx
      .select({ n: sql<number>`count(*)`.mapWith(Number) })
      .from(loginCodes)
      .where(and(eq(loginCodes.phone, phone), gt(loginCodes.createdAt, new Date(now.getTime() - 60 * MINUTE))))
    if ((recent?.n ?? 0) >= CODES_PER_HOUR) return false
    await tx.insert(loginCodes).values({ id: newId('otp'), phone, codeHash, expiresAt: new Date(now.getTime() + CODE_MINUTES * MINUTE), createdAt: now })
    return true
  })
  if (!made) throw refuse('Too many codes for this number. Try again in an hour, or sign in with your PIN.', 'इस नंबर पर बहुत सारे कोड भेजे जा चुके हैं। एक घंटे बाद कोशिश करें, या PIN से साइन इन करें।')
  const isDemoNumber = phone.startsWith('5')
  if (platform.sendSms && !isDemoNumber) {
    try {
      await platform.sendSms(phone, code)
    } catch (error) {
      console.error('sms failed', error)
      throw refuse('We could not send the code just now. Try again, or sign in with your PIN.', 'अभी कोड नहीं भेजा जा सका। फिर कोशिश करें, या PIN से साइन इन करें।')
    }
    return { sent: true, shown: null }
  }
  if (platform.demo || platform.revealCodes) return { sent: true, shown: code }
  throw refuse('Sign-in codes are not set up yet. Ask your society office for a joining link.', 'कोड से साइन इन अभी चालू नहीं है। सोसाइटी ऑफिस से जुड़ने का लिंक मांगें।')
}

/** Accepts the newest code for a number once. Throws, in words, when it is wrong, old or already used. */
async function spendCode({ db, platform }: Ctx, phone: string, code: string): Promise<void> {
  const now = platform.now()
  const [latest] = await db
    .select()
    .from(loginCodes)
    .where(and(eq(loginCodes.phone, phone), isNull(loginCodes.usedAt)))
    .orderBy(desc(loginCodes.createdAt))
    .limit(1)
  if (!latest || latest.expiresAt < now) throw refuse('That code has expired. Ask for a new one.', 'यह कोड पुराना हो गया है। नया कोड मंगाएं।')
  // Counted before it is judged, and by the database, so that a hundred guesses sent at the same moment are still only five.
  const [counted] = await db.update(loginCodes).set({ attempts: sql`${loginCodes.attempts} + 1` }).where(and(eq(loginCodes.id, latest.id), lt(loginCodes.attempts, TRIES_PER_CODE))).returning({ id: loginCodes.id })
  if (!counted) throw refuse('Too many wrong tries. Ask for a new code.', 'कई बार गलत कोड डाला गया। नया कोड मंगाएं।')
  if (latest.codeHash !== (await sha256(`${phone}:${code}`))) throw refuse('That code is not right. Check it and try again.', 'कोड सही नहीं है। देखकर फिर से डालें।')
  const [used] = await db.update(loginCodes).set({ usedAt: now }).where(and(eq(loginCodes.id, latest.id), isNull(loginCodes.usedAt))).returning({ id: loginCodes.id })
  if (!used) throw refuse('That code was already used. Ask for a new one.', 'यह कोड इस्तेमाल हो चुका है। नया कोड मंगाएं।')
}
const sixDigits = z.string().regex(/^\d{6}$/, say('Enter the six digits.', 'कोड के छह अंक डालें।'))

export const authRouter = router({
  /** What the sign-in screen needs to know before anyone has signed in. */
  status: open.query(async ({ ctx }) => {
    const [org] = await ctx.db.select({ id: orgs.id, name: orgs.name }).from(orgs).limit(1)
    return {
      app: brand.name,
      setupNeeded: !org,
      demo: ctx.platform.demo,
      canSendCodes: canSendCodes(ctx.platform),
      pushKey: ctx.platform.pushKey ?? null,
    }
  }),

  /** Sends a six-digit code. Never says whether the number is known, so the list of residents cannot be probed. */
  requestCode: open.input(z.object({ phone: f.phone })).mutation(({ ctx, input }) => {
    limit(`code:${ctx.ip}`, 30, 3600, ...TOO_MANY)
    return sendCode(ctx, input.phone)
  }),

  verifyCode: open.input(z.object({ phone: f.phone, code: sixDigits })).mutation(async ({ ctx, input }) => {
    limit(`verify:${ctx.ip}`, 60, 3600, ...TOO_MANY)
    await spendCode(ctx, input.phone, input.code)
    let [user] = await ctx.db.select().from(users).where(eq(users.phone, input.phone))
    // The number is proven. A stranger gets an empty account and is asked which society they belong to.
    user ??= (await ctx.db.insert(users).values({ id: newId('usr'), phone: input.phone, name: '' }).returning())[0]!
    return { token: await startSession(ctx, user.id), isNew: !user.name }
  }),

  pinLogin: open.input(z.object({ phone: f.phone, pin: f.pin })).mutation(async ({ ctx, input }) => {
    limit(`pin:${ctx.ip}`, 60, 3600, ...TOO_MANY)
    limit(`pin:${input.phone}`, 6, 900, 'Too many wrong PINs. Wait 15 minutes, or sign in with a code.', 'कई बार गलत PIN डाला गया। 15 मिनट रुकें, या कोड से साइन इन करें।')
    const wrong = `wrong-pin:${input.phone}`
    if (isFull(wrong, WRONG_PINS_A_DAY)) throw tooMany('Too many wrong PINs today. Sign in with a code, or ask your society office for a new joining link.', 'आज कई बार गलत PIN डाला गया। कोड से साइन इन करें, या सोसाइटी ऑफिस से जुड़ने का नया लिंक मांगें।')
    const [user] = await ctx.db.select().from(users).where(eq(users.phone, input.phone))
    const right = await checkPin(input.pin, user?.pinHash)
    if (!user || !right) {
      limit(wrong, WRONG_PINS_A_DAY, DAY / 1000, ...TOO_MANY)
      throw refuse('That number and PIN do not match.', 'नंबर या PIN सही नहीं है।')
    }
    return { token: await startSession(ctx, user.id) }
  }),

  setPin: signedIn.input(z.object({ pin: f.pin })).mutation(async ({ ctx, input }) => {
    if (isEasyPin(input.pin)) throw refuse(...EASY_PIN)
    // Otherwise whoever opened the link first could set a PIN and use it later to reach this person's other roles.
    if (ctx.viaLink && (await otherRoles(ctx.db, ctx.user.id, ctx.member?.id ?? null)).length) throw forbid(...staysInOne(ctx))
    await ctx.db.update(users).set({ pinHash: await hashPin(input.pin) }).where(eq(users.id, ctx.user.id))
    return { ok: true }
  }),

  /** Shown on the joining page, so people can see it really is their society before they accept. */
  invite: open.input(z.object({ token: z.string().min(10).max(80) })).query(async ({ ctx, input }) => {
    const [found] = await ctx.db
      .select({ invite: invites, name: users.name, role: memberships.role, society: societies.name, city: societies.city, org: orgs.name })
      .from(invites)
      .innerJoin(users, eq(users.id, invites.userId))
      .innerJoin(memberships, eq(memberships.id, invites.membershipId))
      .innerJoin(orgs, eq(orgs.id, memberships.orgId))
      .leftJoin(societies, eq(societies.id, memberships.societyId))
      .where(eq(invites.tokenHash, await sha256(input.token)))
    if (!found) throw notFound('joining link')
    const state = found.invite.usedAt ? ('used' as const) : found.invite.expiresAt <= ctx.platform.now() ? ('expired' as const) : ('open' as const)
    return { state, name: found.name, role: roleInfo[found.role].label, roleHi: roleInfo[found.role].labelHi, society: found.society ?? found.org, city: found.city ?? '' }
  }),

  /**
   * Turns a joining link into a session. Where codes can be texted, the link alone is not enough: the first call sends a code to
   * the person's own number and the second one brings it back. Without a text service the link has to be trusted, so the session
   * it gives stays in the one role it was made for. Somebody with more than one is let in when whoever made the link runs all of
   * it, and then to all of it: otherwise nobody could help them who has lost their phone, or has no PIN. What was made by somebody
   * who has gone since opens nothing, and once the person is in, every other link to them is dead.
   */
  acceptInvite: open.input(z.object({ token: z.string().min(10).max(80), code: sixDigits.optional() })).mutation(async ({ ctx, input }) => {
    limit(`invite:${ctx.ip}`, 30, 3600, ...TOO_MANY)
    const now = ctx.platform.now()
    const live = and(eq(invites.tokenHash, await sha256(input.token)), isNull(invites.usedAt), gt(invites.expiresAt, now))
    const over = () => refuse('This joining link has already been used or has expired. Ask the office for a new one.', 'यह लिंक इस्तेमाल हो चुका है या पुराना हो गया है। ऑफिस से नया लिंक मांगें।')
    const [found] = await ctx.db.select({ userId: invites.userId, membershipId: invites.membershipId, madeBy: invites.createdBy, phone: users.phone }).from(invites).innerJoin(users, eq(users.id, invites.userId)).where(live)
    if (!found) throw over()
    const byText = Boolean(ctx.platform.sendSms)
    if (byText && !input.code) return { token: null, sentTo: maskPhone(found.phone), shown: (await sendCode(ctx, found.phone)).shown }
    const roles = await activeRoles(ctx.db, found.userId)
    // The role it was made for may have ended since.
    if (!roles.some((r) => r.id === found.membershipId)) throw over()
    const others = roles.filter((r) => r.id !== found.membershipId)
    if (byText) await spendCode(ctx, found.phone, input.code!)
    else if (!(await runsAll(ctx.db, { makerId: found.madeBy, madeFor: found.membershipId, roles }))) {
      if (!others.length) throw over()
      throw refuse('You already use the app. Sign in with your mobile number and PIN, and your new role will be there. If you have no PIN, ask head office for a link.', 'आप पहले से ऐप चलाते हैं। अपने मोबाइल नंबर और PIN से साइन इन करें, नई भूमिका वहीं मिलेगी। PIN नहीं है, तो मुख्यालय से लिंक मांगें।')
    }
    const [used] = await ctx.db.update(invites).set({ usedAt: now }).where(live).returning({ id: invites.id })
    if (!used) throw over()
    await endLinks(ctx.db, found.userId, now)
    // The office makes a second link when the first went to the wrong chat, or the phone is lost. Whoever came in before is out
    // from here on. A code proves the person, so then only what a link had opened is closed.
    if (!byText) await signOutEverywhere(ctx.db, found.userId)
    else {
      const opened = await ctx.db.delete(sessions).where(and(eq(sessions.userId, found.userId), eq(sessions.viaLink, true))).returning({ id: sessions.id })
      if (opened.length) await ctx.db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, found.userId))
    }
    const [seat] = await ctx.db.select({ orgId: memberships.orgId, societyId: memberships.societyId }).from(memberships).where(eq(memberships.id, found.membershipId))
    // Whoever is still listening on a session that has just ended stops hearing anything now, not at the next look.
    touch(ctx, seat!.orgId, null, ['me'], { userIds: [found.userId] })
    // Until now the office saw them as not joined yet.
    touch(ctx, seat!.orgId, seat!.societyId, ['team', 'people', 'org'], { roles: ['supervisor', 'helpdesk', 'admin', 'hq'] })
    return { token: await startSession(ctx, found.userId, found.membershipId, !byText && !others.length), sentTo: null, shown: null }
  }),

  /** Demo only: become one of the sample people. */
  demoLogin: open.input(z.object({ persona: z.string().max(40) })).mutation(async ({ ctx, input }) => {
    if (!ctx.platform.demo) throw forbid('This is only available in the demo.', 'यह सिर्फ़ डेमो में चलता है।')
    const persona = personaById(input.persona)
    if (!persona) throw notFound('person')
    const [found] = await ctx.db
      .select({ userId: users.id, membershipId: memberships.id })
      .from(users)
      .innerJoin(memberships, eq(memberships.userId, users.id))
      .where(and(eq(users.phone, persona.phone), eq(memberships.role, persona.role)))
    if (!found) throw notFound('person')
    return { token: await startSession(ctx, found.userId, found.membershipId) }
  }),

  /** First start of a new installation: the builder and its first head-office user. */
  setup: open
    .input(z.object({ setupKey: z.string().max(200), orgName: f.need('your company name', 'अपनी कंपनी का नाम लिखें।', 80), name: f.personName, phone: f.phone, pin: f.pin }))
    .mutation(async ({ ctx, input }) => {
      limit(`setup:${ctx.ip}`, 10, 3600, ...TOO_MANY)
      if (!ctx.platform.setupKey || input.setupKey.trim() !== ctx.platform.setupKey) throw forbid('That setup key is not right. It is printed in the server log.', 'यह सेटअप की गलत है। सही वाली सर्वर के लॉग में छपी है।')
      if (isEasyPin(input.pin)) throw refuse(...EASY_PIN)
      const done = await ctx.db.transaction(async (tx) => {
        await tx.execute(sql`lock table orgs in exclusive mode`)
        const [exists] = await tx.select({ id: orgs.id }).from(orgs).limit(1)
        if (exists) throw conflict('This installation is already set up. Please sign in.', 'सेटअप पहले ही हो चुका है। कृपया साइन इन करें।')
        const orgId = newId('org')
        const userId = newId('usr')
        const membershipId = newId('mem')
        await tx.insert(orgs).values({ id: orgId, name: input.orgName })
        await tx.insert(users).values({ id: userId, phone: input.phone, name: input.name, pinHash: await hashPin(input.pin) }).onConflictDoNothing()
        const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.phone, input.phone))
        await tx.update(users).set({ name: input.name, pinHash: await hashPin(input.pin) }).where(eq(users.id, user!.id))
        await tx.insert(memberships).values({ id: membershipId, userId: user!.id, orgId, role: 'hq', title: 'Head office' })
        return { userId: user!.id, membershipId }
      })
      return { token: await startSession(ctx, done.userId, done.membershipId) }
    }),

  /** For someone who has proven their number but is not linked to a flat yet. */
  findSociety: signedIn.input(z.object({ query: z.string().trim().min(3, say('Type at least three letters.', 'कम से कम तीन अक्षर लिखें।')).max(60) })).query(async ({ ctx, input }) => {
    const q = `%${input.query.replace(/[%_\\]/g, '')}%`
    return ctx.db
      .select({ id: societies.id, name: societies.name, city: societies.city, tree: societies.tree })
      .from(societies)
      .where(and(eq(societies.status, 'live'), or(ilike(societies.name, q), eq(sql`upper(${societies.code})`, input.query.toUpperCase()))))
      .limit(8)
  }),
  societyTowers: signedIn.input(z.object({ societyId: f.id })).query(({ ctx, input }) =>
    ctx.db
      .select({ id: towers.id, name: towers.name, floors: towers.floors, perFloor: towers.perFloor })
      .from(towers)
      .innerJoin(societies, eq(societies.id, towers.societyId))
      .where(and(eq(towers.societyId, input.societyId), eq(societies.status, 'live')))
      .orderBy(towers.sort),
  ),
  /** Asks the office to link this person to a flat. */
  joinFlat: signedIn
    .input(z.object({ societyId: f.id, unitLabel: f.need('your flat number', 'अपना फ्लैट नंबर लिखें।', 40), name: f.personName, relation: z.enum(['owner', 'tenant', 'family']) }))
    .mutation(async ({ ctx, input }) => {
      limit(`join:${ctx.user.id}`, 10, 3600, ...TOO_MANY)
      const [society] = await ctx.db.select().from(societies).where(and(eq(societies.id, input.societyId), eq(societies.status, 'live')))
      if (!society) throw notFound('society')
      // Asking for a flat puts on the resident's hat, which this person may already have there. A joining link opens one role and no other.
      if (ctx.viaLink && !(ctx.member?.role === 'resident' && ctx.member.societyId === society.id)) throw forbid(...staysInOne(ctx))
      const wanted = input.unitLabel.toUpperCase()
      const close = flatFinder(await ctx.db.select({ id: units.id, label: units.label }).from(units).where(eq(units.societyId, society.id)).orderBy(units.label))(wanted)
      if (close.length > 1) throw refuse(`${wanted} could be ${orList(close.map((u) => u.label))}. Write the tower as well.`, `${wanted} कौन सा है: ${orList(close.map((u) => u.label), 'hi')}? टावर भी लिखें।`)
      const [unit] = close
      if (!unit) throw refuse(`${society.name} has no flat ${wanted}. Check the tower and number.`, `${society.name} में फ्लैट ${wanted} नहीं है। टावर और नंबर फिर से देखें।`)
      let request = newId('res')
      const membershipId = await ctx.db.transaction(async (tx) => {
        const [existing] = await tx.select({ id: residents.id, status: residents.status }).from(residents).where(and(eq(residents.userId, ctx.user.id), eq(residents.unitId, unit.id), ne(residents.status, 'moved_out')))
        if (existing?.status === 'active') throw conflict('You are already linked to this flat.', 'आप इस फ्लैट से पहले ही जुड़े हुए हैं।')
        if (existing) request = existing.id
        else {
          await tx.insert(residents).values({ id: request, societyId: society.id, unitId: unit.id, userId: ctx.user.id, name: input.name, phone: ctx.user.phone, relation: input.relation, status: 'pending' }).onConflictDoNothing()
        }
        await tx.update(users).set({ name: input.name }).where(eq(users.id, ctx.user.id))
        await tx.insert(memberships).values({ id: newId('mem'), userId: ctx.user.id, orgId: society.orgId, societyId: society.id, role: 'resident', title: '' }).onConflictDoNothing()
        const [m] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, ctx.user.id), eq(memberships.societyId, society.id), eq(memberships.role, 'resident')))
        await tx.update(sessions).set({ membershipId: m!.id }).where(eq(sessions.id, ctx.sessionId))
        return m!.id
      })
      await notify(ctx, { orgId: society.orgId, societyId: society.id, to: { roles: ['helpdesk', 'admin'] }, kind: 'resident_waiting', params: { name: input.name, unit: unit.label }, link: `/people/requests?id=${request}` })
      touch(ctx, society.orgId, society.id, ['people', 'society'], { roles: ['helpdesk', 'admin'] })
      return { membershipId }
    }),

  logout: signedIn.mutation(async ({ ctx }) => {
    await ctx.db.delete(sessions).where(eq(sessions.id, ctx.sessionId))
    // A page left open in another tab hears nothing more from now on, and shows the door instead of what was on it.
    if (ctx.me) touch(ctx, ctx.me.orgId, null, ['me'], { userIds: [ctx.user.id] })
    endCookie(ctx)
    return { ok: true }
  }),
})
