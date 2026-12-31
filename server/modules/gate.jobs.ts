import { and, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm'
import { DAY, HOUR } from '@shared/time'
import { liveSocieties, type Job } from '../core/jobs'
import { notify, touch } from '../core/notify'
import { schema } from '../db/client'

const { visits, parcels, units, files, loginCodes, sessions, notifications, auditLog } = schema

export const gateJobs: Job[] = [
  {
    /** Writes down what screens already show: the ring gave up. */
    name: 'gate.rings',
    every: { seconds: 10 },
    run: async (s) => {
      const done = await s.db
        .update(visits)
        .set({ status: 'no_reply' })
        .where(and(eq(visits.status, 'waiting'), lt(visits.ringUntil, s.platform.now())))
        .returning({ societyId: visits.societyId, unitId: visits.unitId })
      if (!done.length) return
      const orgs = new Map((await liveSocieties(s)).map((x) => [x.id, x.orgId]))
      for (const v of done) touch(s, orgs.get(v.societyId)!, v.societyId, ['gate'], { unitIds: [v.unitId], roles: ['guard', 'admin'] })
    },
  },
  {
    /** Deliveries and cabs nobody checked out are closed overnight; guests get an extra day. Marked as closed by the system. */
    name: 'gate.nightly',
    every: { dailyAt: '03:00' },
    run: async (s) => {
      const now = s.platform.now()
      const close = { status: 'left' as const, leftVia: 'system' as const, leftAt: now }
      await s.db.update(visits).set(close).where(and(eq(visits.status, 'inside'), inArray(visits.kind, ['delivery', 'cab', 'service', 'child_exit']), lt(visits.enteredAt, new Date(now.getTime() - 4 * HOUR))))
      await s.db.update(visits).set(close).where(and(eq(visits.status, 'inside'), lt(visits.enteredAt, new Date(now.getTime() - 36 * HOUR))))
    },
  },
  {
    name: 'gate.parcels',
    every: { dailyAt: '18:00' },
    run: async (s) => {
      const now = s.platform.now()
      const waiting = await s.db
        .select({ id: parcels.id, courier: parcels.courier, pieces: parcels.pieces, code: parcels.code, unitId: parcels.unitId, unit: units.label, societyId: parcels.societyId })
        .from(parcels)
        .innerJoin(units, eq(units.id, parcels.unitId))
        .where(and(eq(parcels.status, 'held'), lt(parcels.receivedAt, new Date(now.getTime() - DAY))))
        .limit(1000)
      const orgs = new Map((await liveSocieties(s)).map((x) => [x.id, x.orgId]))
      for (const p of waiting)
        await notify(s, { orgId: orgs.get(p.societyId)!, societyId: p.societyId, to: { unitIds: [p.unitId] }, kind: 'parcel_in', params: p, link: '/resident/gate?tab=parcels', topic: 'parcels' })
    },
  },
  {
    /** Keeps only what each society has said it keeps. */
    name: 'privacy.purge',
    every: { dailyAt: '03:30' },
    run: async (s) => {
      const now = s.platform.now()
      const ago = (days: number) => new Date(now.getTime() - days * DAY)
      for (const soc of await liveSocieties(s)) {
        const { visitorPhotoDays, visitorLogDays } = soc.settings.retention
        await s.db.delete(files).where(and(eq(files.societyId, soc.id), eq(files.kind, 'visitor'), lt(files.createdAt, ago(visitorPhotoDays))))
        await s.db.update(visits).set({ photoId: null }).where(and(eq(visits.societyId, soc.id), isNotNull(visits.photoId), lt(visits.createdAt, ago(visitorPhotoDays))))
        // The entry stays for the count; the person in it does not.
        await s.db
          .update(visits)
          .set({ name: 'Visitor', phone: null, vehicleNo: '', note: '' })
          .where(and(eq(visits.societyId, soc.id), lt(visits.createdAt, ago(visitorLogDays)), sql`${visits.name} <> 'Visitor'`))
      }
      await s.db.delete(loginCodes).where(lt(loginCodes.createdAt, ago(2)))
      await s.db.delete(sessions).where(lt(sessions.expiresAt, now))
      await s.db.delete(notifications).where(lt(notifications.createdAt, ago(90)))
      await s.db.delete(auditLog).where(lt(auditLog.createdAt, ago(3 * 365)))
    },
  },
]
