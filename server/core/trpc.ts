import { initTRPC } from '@trpc/server'
import { and, eq } from 'drizzle-orm'
import superjson from 'superjson'
import { ZodError, type z } from 'zod'
import type { Permission } from '@shared/roles'
import { inHindi, type Pair } from '@shared/say'
import { schema } from '../db/client'
import { wear, type Ctx, type Me, type Membership, type Society, type User } from './context'
import { once } from './once'
import { BROKEN, forbid, notAllowed, Refusal, refuse, SIGNED_OUT, UNCONFIRMED } from './refuse'

export { conflict, forbid, notAllowed, notFound, refuse } from './refuse'

const UNREAD: Pair = ['We could not read that. Please reload the page and try again.', 'यह ठीक से नहीं पहुंचा। पेज दोबारा खोलकर फिर कोशिश करें।']

/** What a rule says about its field. One without words of its own only speaks to programmers, so it is put into words here. */
function wrongWith(issue: z.core.$ZodIssue): Pair {
  const hi = inHindi(issue.message)
  if (hi) return [issue.message, hi]
  if (issue.code === 'too_big' && issue.origin === 'string') return [`Keep this under ${issue.maximum} characters.`, `इसे ${issue.maximum} अक्षरों से छोटा रखें।`]
  return ['Check what you entered and try again.', 'आपने जो भरा है उसे देखकर फिर कोशिश करें।']
}

const t = initTRPC.context<Ctx>().create({
  transformer: superjson,
  // The static demo runs this same server inside the page.
  allowOutsideOfServer: true,
  errorFormatter({ shape, error, ctx }) {
    // People see the first thing that is wrong with their input, in words, not a JSON dump.
    const issue = error.cause instanceof ZodError ? error.cause.issues[0] : undefined
    // What is neither of these nor broken comes from tRPC: a request that could not even be read, or one from a page that is out of date.
    const [en, hi] = issue ? wrongWith(issue) : error instanceof Refusal ? error.words : error.code === 'INTERNAL_SERVER_ERROR' ? BROKEN : UNREAD
    return {
      ...shape,
      message: ctx ? ctx.t(en, hi) : en,
      data: { code: shape.data.code, httpStatus: shape.data.httpStatus, field: issue?.path.join('.') ?? null },
    }
  },
})

export const router = t.router
export const createCaller = t.createCallerFactory

const EARLIEST = Date.UTC(1900, 0, 1)
const LATEST = Date.UTC(2200, 0, 1)
/** No input of ours is nested deeper than this. */
const DEEPEST = 12

/**
 * What no column can hold and nobody means: a null character, half of an emoji, a day in another millennium. Says what is
 * wrong, or null when all is well. `seen` is what has been looked at already: one part of an input can hang in many places at
 * once, those places in many others, and walking every way to it would keep the server busy for hours over a few lines of text.
 */
function unfit(value: unknown, seen = new Set<object>(), depth = 0): Pair | null {
  if (typeof value === 'string') return value.includes('\0') || /\p{Cs}/u.test(value) ? ['There is a sign in that text that we cannot keep. Please type it again.', 'इसमें कोई ऐसा निशान है जो सेव नहीं हो सकता। दोबारा लिखें।'] : null
  if (value instanceof Date) return value.getTime() >= EARLIEST && value.getTime() < LATEST ? null : ['Check the date.', 'तारीख फिर से देखें।']
  if (typeof value !== 'object' || value === null || seen.has(value)) return null
  if (depth === DEEPEST) return UNREAD
  seen.add(value)
  for (const part of Object.values(value)) {
    const wrong = unfit(part, seen, depth + 1)
    if (wrong) return wrong
  }
  return null
}

/** Checked here once, for every procedure there is and every one still to come. The database would only answer with an error nobody understands. */
const procedure = t.procedure.use(async ({ getRawInput, next }) => {
  const wrong = unfit(await getRawInput())
  if (wrong) throw refuse(...wrong)
  return next()
})

/** Anyone, signed in or not. */
export const open = procedure

export interface SignedIn extends Ctx {
  user: User
  sessionId: string
}
/** Signed in, whatever hat they wear. */
export const signedIn = procedure
  .use(({ ctx, next }) => {
    if (!ctx.user || !ctx.sessionId) throw new Refusal('UNAUTHORIZED', ...SIGNED_OUT)
    return next({ ctx: { ...ctx, user: ctx.user, sessionId: ctx.sessionId } })
  })
  .use(({ ctx, type, path, next }) => (type === 'mutation' && ctx.tap ? once({ ...ctx, tap: ctx.tap }, path, () => next()) : next()))

export interface InSociety extends SignedIn {
  member: Membership
  society: Society
  me: Me & { societyId: string }
}

/** Anyone can say which flat is theirs. Until the office agrees they may call for help, and nothing else in the society is open to them. */
function mustBeConfirmed(me: Me): void {
  if (me.role === 'resident' && !me.unitIds.length) throw forbid(...UNCONFIRMED)
}
/** A child with an account sees the flat. Whatever binds the family or costs money is for a grown-up. */
const FOR_GROWN_UPS: Pair = ['A grown-up in the flat has to do this.', 'यह घर के किसी बड़े को करना है।']
export function mustBeGrown(me: Me): void {
  if (me.child) throw forbid(...FOR_GROWN_UPS)
}
const NOT_HERE: Pair = ['You no longer have access to this society.', 'इस सोसाइटी में अब आपका अकाउंट चालू नहीं है।']
/** Why somebody who acts in no society gets no answer. */
export const nowhere = (ctx: Ctx) => (ctx.me && ctx.member ? refuse('Choose a society first.', 'पहले सोसाइटी चुनें।') : forbid(...NOT_HERE))

/** Lets somebody in who acts in one society and is allowed one of these, or says why not. */
export function admit(ctx: SignedIn, permissions: Permission[]): InSociety {
  const { me, member, society } = ctx
  if (!me || !member) throw nowhere(ctx)
  if (!permissions.some((p) => me.can(p))) throw me.child && permissions.includes('gate.approve') ? forbid(...FOR_GROWN_UPS) : notAllowed()
  if (!permissions.includes('sos.raise')) mustBeConfirmed(me)
  if (!society) throw nowhere(ctx)
  return { ...ctx, member, society, me: { ...me, societyId: society.id } }
}
/**
 * The workhorse: signed in, acting in one society, and allowed to do this.
 * Every query inside must still filter by `ctx.society.id`.
 */
export const allow = (...permissions: Permission[]) => signedIn.use(({ ctx, next }) => next({ ctx: admit(ctx, permissions) }))

/**
 * The same person in another of their roles. For what belongs to the role somebody had on when they asked for it, whatever the app is on by
 * now. Without that role any more, or with a joining link, which is for one role only, it is the one that is on.
 */
export async function inRole(ctx: SignedIn, membershipId: string | undefined): Promise<SignedIn> {
  if (!membershipId || ctx.viaLink || membershipId === ctx.member?.id) return ctx
  const { memberships } = schema
  const [other] = await ctx.db.select().from(memberships).where(and(eq(memberships.id, membershipId), eq(memberships.userId, ctx.user.id), eq(memberships.status, 'active')))
  return other ? { ...ctx, ...(await wear(ctx.db, ctx.user, other, null)) } : ctx
}

/** Lets in whoever belongs to the society they act in, whatever they are there. */
export function belonging(ctx: SignedIn): InSociety {
  const { me, member, society } = ctx
  if (!me || !member || !society) throw nowhere(ctx)
  mustBeConfirmed(me)
  return { ...ctx, member, society, me: { ...me, societyId: society.id } }
}
/** Any member of the society, staff or resident. */
export const member = signedIn.use(({ ctx, next }) => next({ ctx: belonging(ctx) }))

export interface InOrg extends SignedIn {
  member: Membership
  me: Me
}
/** Head office, across every society it runs. */
export const allowOrg = (permission: Permission) =>
  signedIn.use(({ ctx, next }) => {
    const { me, member: m } = ctx
    if (!me || !m || !me.can(permission)) throw forbid('Only head office can do this.', 'यह सिर्फ़ मुख्यालय कर सकता है।')
    return next({ ctx: { ...ctx, member: m, me } })
  })
