import { and, eq, gte, inArray, or, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { visible } from '@shared/forms'
import { newId } from '@shared/ids'
import { schema } from '../db/client'
import { mayOpenPaper } from '../modules/community'
import { mayRead as mayReadTicket } from '../modules/tickets.view'
import { everyHome, type Ctx } from './context'
import { notFound, SIGNED_OUT, UNCONFIRMED } from './refuse'
import type { InSociety } from './trpc'

export const MAX_FILE_BYTES = 4 * 1024 * 1024
const { files, tickets, ticketPhotos, visits, parcels, helpers, helperUnits, compliances } = schema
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

const TOO_BIG = ['That file is too big. The limit is 4 MB.', 'फ़ाइल बहुत बड़ी है। 4 MB तक की फ़ाइल भेजें।'] as const

export async function saveFile(ctx: Ctx, req: Request): Promise<Response> {
  const no = (status: number, en: string, hi: string) => Response.json({ message: ctx.t(en, hi) }, { status })
  if (!ctx.me || !ctx.user) return no(401, ...SIGNED_OUT)
  const url = new URL(req.url)
  const kind = url.searchParams.get('kind') as FileKind | null
  if (!kind || !KINDS.includes(kind)) return no(400, 'Unknown kind of file.', 'इस तरह की फ़ाइल यहां नहीं रखी जाती।')
  // Anybody can ask to join a flat. Until the office agrees, the only picture they may leave here is their own.
  if (ctx.me.role === 'resident' && !ctx.me.unitIds.length && kind !== 'avatar') return no(403, ...UNCONFIRMED)
  const declared = Number(req.headers.get('content-length') ?? 0)
  if (declared > MAX_FILE_BYTES) return no(413, ...TOO_BIG)
  const bytes = new Uint8Array(await req.arrayBuffer())
  if (!bytes.length) return no(400, 'The file is empty.', 'फ़ाइल खाली है।')
  if (bytes.length > MAX_FILE_BYTES) return no(413, ...TOO_BIG)
  const mime = sniff(bytes)
  if (!mime) return no(415, 'Please use a JPG, PNG or WebP photo, or a PDF.', 'JPG, PNG या WebP फ़ोटो चुनें, या PDF।')
  if (mime === 'application/pdf' && kind !== 'document' && kind !== 'bill') return no(415, 'Please use a photo here.', 'यहां फ़ोटो लगाएं।')
  const id = newId('fil')
  await ctx.db.insert(files).values({
    id,
    orgId: ctx.me.orgId,
    societyId: ctx.me.societyId,
    ownerId: ctx.user.id,
    kind,
    name: visible(url.searchParams.get('name') ?? '').slice(0, 120),
    mime,
    size: bytes.length,
    bytes,
  })
  return Response.json({ id, mime, size: bytes.length })
}

export async function readFile(ctx: Ctx, id: string): Promise<Response> {
  if (!ctx.me || !ctx.user) return Response.json({ message: ctx.t(...SIGNED_OUT) }, { status: 401 })
  const [file] = /^[\w-]{3,60}$/.test(id) ? await ctx.db.select().from(files).where(eq(files.id, id)) : []
  if (!file || !(await mayRead(ctx, file))) return Response.json({ message: ctx.t(...notFound('file').words) }, { status: 404 })
  return new Response(file.bytes as unknown as BodyInit, {
    headers: {
      'content-type': file.mime,
      'content-length': String(file.size),
      // What is behind an id never changes. Pictures of visitors are deleted on a schedule, so no phone may keep one for a year.
      'cache-control': file.kind === 'visitor' ? 'private, max-age=86400' : 'private, max-age=31536000, immutable',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      ...(file.mime === 'application/pdf' ? { 'content-disposition': `inline; filename="${file.name.replace(/[^\w. -]/g, '') || 'document.pdf'}"` } : {}),
    },
  })
}

/** Gate pictures are for the people living in the flat, from the day they moved in. */
const livingThere = (homes: readonly { unitId: string; since: Date }[], unit: AnyPgColumn, at: AnyPgColumn) => (homes.length ? or(...homes.map((h) => and(eq(unit, h.unitId), gte(at, h.since)))) : sql`false`)

/** Staff can open what their job needs. Residents can open what concerns their own flat. A picture goes by the rule of the thing it belongs to. */
async function mayRead(ctx: Ctx, file: typeof files.$inferSelect): Promise<boolean> {
  const me = ctx.me!
  // The bell finds somebody whatever their app is on, and with it comes the face of who is ringing. Only since they live there.
  if (file.kind === 'visitor') {
    const homes = await everyHome(ctx)
    const [mine] = homes.length ? await ctx.db.select({ id: visits.id }).from(visits).where(and(eq(visits.photoId, file.id), livingThere(homes, visits.unitId, visits.createdAt))).limit(1) : []
    if (mine) return true
  }
  if (file.orgId !== me.orgId) return false
  // Their own face goes with them from one society to the next. Everything else stays where it was taken.
  if (file.kind === 'avatar' && file.ownerId === me.userId) return true
  if (me.role === 'hq') return true
  const { db, member, society } = ctx
  if (!member || !society || (file.societyId && file.societyId !== society.id)) return false
  if (file.ownerId === me.userId) return true
  if (me.role === 'resident' && !me.unitIds.length) return false
  if (file.kind === 'avatar') return true
  const here = { ...ctx, member, society, me: { ...me, societyId: society.id } } as InSociety
  switch (file.kind) {
    case 'ticket': {
      const [row] = await db
        .select({ id: tickets.id })
        .from(ticketPhotos)
        .innerJoin(tickets, eq(tickets.id, ticketPhotos.ticketId))
        .where(and(eq(ticketPhotos.fileId, file.id), eq(tickets.societyId, society.id), mayReadTicket(here)))
        .limit(1)
      return Boolean(row)
    }
    case 'visitor':
      return me.can('gate.log')
    case 'parcel': {
      if (me.can('gate.log')) return true
      const [row] = await db.select({ id: parcels.id }).from(parcels).where(and(eq(parcels.photoId, file.id), livingThere(me.lives, parcels.unitId, parcels.receivedAt))).limit(1)
      return Boolean(row)
    }
    case 'helper': {
      if (me.can('helper.manage') || me.can('gate.log')) return true
      const [row] = await db
        .select({ id: helpers.id })
        .from(helpers)
        .innerJoin(helperUnits, eq(helperUnits.helperId, helpers.id))
        .where(and(eq(helpers.photoId, file.id), eq(helperUnits.active, true), inArray(helperUnits.unitId, me.lives.map((l) => l.unitId))))
        .limit(1)
      return Boolean(row)
    }
    case 'document': {
      if (await mayOpenPaper(here, file.id)) return true
      if (!me.can('asset.view')) return false
      const [licence] = await db.select({ id: compliances.id }).from(compliances).where(and(eq(compliances.fileId, file.id), eq(compliances.societyId, society.id))).limit(1)
      return Boolean(licence)
    }
    case 'bill':
      return me.can('expense.view')
    case 'payment':
      return me.can('payment.record') || me.can('bill.view')
    case 'patrol':
      return me.can('patrol.review')
    case 'incident':
      return me.can('incident.manage') || me.can('people.manage')
    case 'upkeep':
      return me.can('asset.view')
    default:
      return false
  }
}
