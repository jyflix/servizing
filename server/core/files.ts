import { and, eq, gte, inArray, or, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { newId } from '@shared/ids'
import { schema } from '../db/client'
import type { Ctx } from './context'

export const MAX_FILE_BYTES = 4 * 1024 * 1024
const { files, tickets, ticketPhotos, visits, parcels, helpers, helperUnits, documents, notices, residents } = schema
type FileKind = (typeof files.$inferSelect)['kind']
const KINDS = files.kind.enumValues

/** Trusts the bytes, not the label the client sends. */
export function sniff(b: Uint8Array): string | null {
  const at = (i: number, ...v: number[]) => v.every((x, k) => b[i + k] === x)
  if (at(0, 0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (at(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png'
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp'
  if (at(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf'
  return null
}

const say = (status: number, message: string) => Response.json({ message }, { status })

export async function saveFile(ctx: Ctx, req: Request): Promise<Response> {
  if (!ctx.me || !ctx.user) return say(401, 'Please sign in again.')
  const url = new URL(req.url)
  const kind = url.searchParams.get('kind') as FileKind | null
  if (!kind || !KINDS.includes(kind)) return say(400, 'Unknown kind of file.')
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > MAX_FILE_BYTES) return say(413, 'That file is too big. The limit is 4 MB.')
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (!bytes.length) return say(400, 'The file is empty.')
  if (bytes.length > MAX_FILE_BYTES) return say(413, 'That file is too big. The limit is 4 MB.')
  const mime = sniff(bytes)
  if (!mime) return say(415, 'Please use a JPG, PNG or WebP photo, or a PDF.')
  if (mime === 'application/pdf' && kind !== 'document' && kind !== 'bill') return say(415, 'Please use a photo here.')
  const id = newId('fil')
  await ctx.db.insert(files).values({
    id,
    orgId: ctx.me.orgId,
    societyId: ctx.me.societyId,
    ownerId: ctx.user.id,
    kind,
    name: (url.searchParams.get('name') ?? '').slice(0, 120),
    mime,
    size: bytes.length,
    bytes,
  })
  return Response.json({ id, mime, size: bytes.length })
}

export async function readFile(ctx: Ctx, id: string): Promise<Response> {
  if (!ctx.me || !ctx.user) return say(401, 'Please sign in again.')
  const [file] = await ctx.db.select().from(files).where(eq(files.id, id))
  if (!file || !(await mayRead(ctx, file))) return say(404, 'We could not find that file.')
  return new Response(file.bytes as unknown as BodyInit, {
    headers: {
      'content-type': file.mime,
      'content-length': String(file.size),
      'cache-control': 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      ...(file.mime === 'application/pdf' ? { 'content-disposition': `inline; filename="${file.name.replace(/[^\w. -]/g, '') || 'document.pdf'}"` } : {}),
    },
  })
}

/** Staff can open what their job needs. Residents can open what concerns their own flat. */
async function mayRead(ctx: Ctx, file: typeof files.$inferSelect): Promise<boolean> {
  const me = ctx.me!
  if (file.orgId && file.orgId !== me.orgId) return false
  if (file.ownerId === me.userId) return true
  if (me.role === 'hq') return true
  if (file.societyId && file.societyId !== me.societyId) return false
  if (file.kind === 'avatar') return true
  const { db } = ctx
  const mine = me.unitIds.length ? me.unitIds : ['-']
  /** Gate pictures are for the people living in the flat, from the day they moved in. */
  const livingThere = (unit: AnyPgColumn, at: AnyPgColumn) => (me.lives.length ? or(...me.lives.map((l) => and(eq(unit, l.unitId), gte(at, l.since)))) : sql`false`)
  switch (file.kind) {
    case 'ticket': {
      if (me.can('ticket.viewAll') || me.can('ticket.work')) return true
      const [row] = await db
        .select({ unitId: tickets.unitId, raisedBy: tickets.raisedBy })
        .from(ticketPhotos)
        .innerJoin(tickets, eq(tickets.id, ticketPhotos.ticketId))
        .where(eq(ticketPhotos.fileId, file.id))
      return Boolean(row && (row.unitId === null || row.raisedBy === me.userId || mine.includes(row.unitId)))
    }
    case 'visitor': {
      if (me.can('gate.log')) return true
      const [row] = await db.select({ id: visits.id }).from(visits).where(and(eq(visits.photoId, file.id), livingThere(visits.unitId, visits.createdAt)))
      return Boolean(row)
    }
    case 'parcel': {
      if (me.can('gate.log')) return true
      const [row] = await db.select({ id: parcels.id }).from(parcels).where(and(eq(parcels.photoId, file.id), livingThere(parcels.unitId, parcels.receivedAt)))
      return Boolean(row)
    }
    case 'helper': {
      if (me.can('helper.manage') || me.can('gate.log')) return true
      const [row] = await db
        .select({ id: helpers.id })
        .from(helpers)
        .innerJoin(helperUnits, eq(helperUnits.helperId, helpers.id))
        .where(and(eq(helpers.photoId, file.id), inArray(helperUnits.unitId, mine)))
      return Boolean(row)
    }
    case 'document': {
      const [doc] = await db.select({ audience: documents.audience }).from(documents).where(eq(documents.fileId, file.id))
      const [notice] = doc ? [] : await db.select({ audience: notices.audience }).from(notices).where(eq(notices.fileId, file.id))
      const audience = doc?.audience ?? notice?.audience
      if (!audience) return false
      if (me.role !== 'resident' || audience === 'everyone' || audience === 'residents') return true
      if (audience === 'staff') return false
      const [as] = await db
        .select({ id: residents.id })
        .from(residents)
        .where(and(eq(residents.userId, me.userId), eq(residents.societyId, me.societyId!), eq(residents.status, 'active'), eq(residents.relation, audience === 'owners' ? 'owner' : 'tenant')))
        .limit(1)
      return Boolean(as) || (audience === 'owners' && me.committee)
    }
    case 'bill':
      return me.can('expense.view')
    case 'payment':
      return me.can('payment.record') || me.can('bill.view')
    case 'patrol':
    case 'incident':
      return me.can('patrol.review') || me.can('incident.report')
    case 'upkeep':
      return me.can('asset.view')
    default:
      return false
  }
}
