import { initTRPC, TRPCError } from '@trpc/server'
import superjson from 'superjson'
import { ZodError } from 'zod'
import type { Permission } from '@shared/roles'
import type { Ctx, Me, Membership, Society, User } from './context'

const t = initTRPC.context<Ctx>().create({
  transformer: superjson,
  // The static demo runs this same server inside the page.
  allowOutsideOfServer: true,
  errorFormatter({ shape, error }) {
    // People see the first thing that is wrong with their input, in words, not a JSON dump.
    const issue = error.cause instanceof ZodError ? error.cause.issues[0] : undefined
    const hidden = error.code === 'INTERNAL_SERVER_ERROR'
    // What we refuse ourselves is written for people and has no cause. This is a request that could not even be read.
    const garbled = error.code === 'BAD_REQUEST' && error.cause
    return {
      ...shape,
      message: issue ? issue.message : hidden ? 'Something went wrong on our side. Please try again.' : garbled ? 'We could not read that. Please reload the page and try again.' : shape.message,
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
function unfit(value: unknown, seen = new Set<object>(), depth = 0): string | null {
  if (typeof value === 'string') return value.includes('\0') || /\p{Cs}/u.test(value) ? 'There is a sign in that text that we cannot keep. Please type it again.' : null
  if (value instanceof Date) return value.getTime() >= EARLIEST && value.getTime() < LATEST ? null : 'Check the date.'
  if (typeof value !== 'object' || value === null || seen.has(value)) return null
  if (depth === DEEPEST) return 'We could not read that. Please reload the page and try again.'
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
  if (wrong) throw refuse(wrong)
  return next()
})

/** Anyone, signed in or not. */
export const open = procedure

export interface SignedIn extends Ctx {
  user: User
  sessionId: string
}
/** Signed in, whatever hat they wear. */
export const signedIn = procedure.use(({ ctx, next }) => {
  if (!ctx.user || !ctx.sessionId) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Please sign in again.' })
  return next({ ctx: { ...ctx, user: ctx.user, sessionId: ctx.sessionId } })
})

export interface InSociety extends SignedIn {
  member: Membership
  society: Society
  me: Me & { societyId: string }
}

/** Anyone can say which flat is theirs. Until the office agrees they may call for help, and nothing else in the society is open to them. */
function mustBeConfirmed(me: Me): void {
  if (me.role === 'resident' && !me.unitIds.length) throw new TRPCError({ code: 'FORBIDDEN', message: 'The office has to confirm your flat first.' })
}

/**
 * The workhorse: signed in, acting in one society, and allowed to do this.
 * Every query inside must still filter by `ctx.society.id`.
 */
export const allow = (...permissions: Permission[]) =>
  signedIn.use(({ ctx, next }) => {
    const { me, member, society } = ctx
    if (!me || !member) throw new TRPCError({ code: 'FORBIDDEN', message: 'You no longer have access to this society.' })
    if (!permissions.some((p) => me.can(p))) throw new TRPCError({ code: 'FORBIDDEN', message: me.child && permissions.includes('gate.approve') ? 'A grown-up in the flat has to do this.' : 'Your role does not allow this.' })
    if (!permissions.includes('sos.raise')) mustBeConfirmed(me)
    if (!society) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a society first.' })
    return next({ ctx: { ...ctx, member, society, me: { ...me, societyId: society.id } } })
  })

/** Any member of the society, staff or resident. `unconfirmed` lets in people the office has not answered yet. */
const memberOf = (unconfirmed: boolean) =>
  signedIn.use(({ ctx, next }) => {
    const { me, member: m, society } = ctx
    if (!me || !m) throw new TRPCError({ code: 'FORBIDDEN', message: 'You no longer have access to this society.' })
    if (!society) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a society first.' })
    if (!unconfirmed) mustBeConfirmed(me)
    return next({ ctx: { ...ctx, member: m, society, me: { ...me, societyId: society.id } } })
  })
export const member = memberOf(false)
export const evenUnconfirmed = memberOf(true)

export interface InOrg extends SignedIn {
  member: Membership
  me: Me
}
/** Head office, across every society it runs. */
export const allowOrg = (permission: Permission) =>
  signedIn.use(({ ctx, next }) => {
    const { me, member: m } = ctx
    if (!me || !m || !me.can(permission)) throw new TRPCError({ code: 'FORBIDDEN', message: 'Only head office can do this.' })
    return next({ ctx: { ...ctx, member: m, me } })
  })

export const notFound = (what: string) => new TRPCError({ code: 'NOT_FOUND', message: `We could not find that ${what}.` })
export const refuse = (message: string) => new TRPCError({ code: 'BAD_REQUEST', message })
export const conflict = (message: string) => new TRPCError({ code: 'CONFLICT', message })
export const forbid = (message = 'Your role does not allow this.') => new TRPCError({ code: 'FORBIDDEN', message })
