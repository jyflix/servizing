import { initTRPC, TRPCError } from '@trpc/server'
import superjson from 'superjson'
import { ZodError } from 'zod'
import type { Permission } from '@shared/roles'
import type { Ctx, Me, Membership, Society, User } from './context'

const t = initTRPC.context<Ctx>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    // People see the first thing that is wrong with their input, in words, not a JSON dump.
    const issue = error.cause instanceof ZodError ? error.cause.issues[0] : undefined
    const hidden = error.code === 'INTERNAL_SERVER_ERROR'
    return {
      ...shape,
      message: issue ? issue.message : hidden ? 'Something went wrong on our side. Please try again.' : shape.message,
      data: { code: shape.data.code, httpStatus: shape.data.httpStatus, field: issue?.path.join('.') ?? null },
    }
  },
})

export const router = t.router
export const createCaller = t.createCallerFactory

/** Anyone, signed in or not. */
export const open = t.procedure

export interface SignedIn extends Ctx {
  user: User
  sessionId: string
}
/** Signed in, whatever hat they wear. */
export const signedIn = t.procedure.use(({ ctx, next }) => {
  if (!ctx.user || !ctx.sessionId) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'Please sign in again.' })
  return next({ ctx: { ...ctx, user: ctx.user, sessionId: ctx.sessionId } })
})

export interface InSociety extends SignedIn {
  member: Membership
  society: Society
  me: Me & { societyId: string }
}

/**
 * The workhorse: signed in, acting in one society, and allowed to do this.
 * Every query inside must still filter by `ctx.society.id`.
 */
export const allow = (...permissions: Permission[]) =>
  signedIn.use(({ ctx, next }) => {
    const { me, member, society } = ctx
    if (!me || !member) throw new TRPCError({ code: 'FORBIDDEN', message: 'You no longer have access to this society.' })
    if (!permissions.some((p) => me.can(p))) throw new TRPCError({ code: 'FORBIDDEN', message: 'Your role does not allow this.' })
    if (!society) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a society first.' })
    return next({ ctx: { ...ctx, member, society, me: { ...me, societyId: society.id } } })
  })

/** Any member of the society, staff or resident. */
export const member = signedIn.use(({ ctx, next }) => {
  const { me, member: m, society } = ctx
  if (!me || !m) throw new TRPCError({ code: 'FORBIDDEN', message: 'You no longer have access to this society.' })
  if (!society) throw new TRPCError({ code: 'BAD_REQUEST', message: 'Choose a society first.' })
  return next({ ctx: { ...ctx, member: m, society, me: { ...me, societyId: society.id } } })
})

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
