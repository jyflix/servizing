import { and, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { DAY, daysBetween, HOUR, istDay } from '@shared/time'
import { AT_GATE_MS } from '@shared/visits'
import { movedInAt } from '../core/context'
import { liveSocieties, type Job } from '../core/jobs'
import { notify, touch } from '../core/notify'
import { schema } from '../db/client'

const { visits, passes, parcels, units, societies, files, loginCodes, sessions, notifications, auditLog, taps } = schema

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
      for (const v of done) touch(s, orgs.get(v.societyId)!, v.societyId, ['gate'], { unitIds: [v.unitId], livingThere: true, roles: ['guard', 'admin'] })
    },
  },
  {
    /**
     * Deliveries and cabs nobody checked out are closed overnight; guests get an extra day. Marked as closed by the system. Of a child it
     * says only that nobody saw them come back, and the screens say it like that.
     */
    name: 'gate.nightly',
    every: { dailyAt: '03:00' },
    run: async (s) => {
      const now = s.platform.now()
      const close = { status: 'left' as const, leftVia: 'system' as const, leftAt: now }
      await s.db.update(visits).set(close).where(and(eq(visits.status, 'inside'), inArray(visits.kind, ['delivery', 'cab', 'service', 'child_exit']), lt(visits.enteredAt, new Date(now.getTime() - 4 * HOUR))))
      await s.db.update(visits).set(close).where(and(eq(visits.status, 'inside'), lt(visits.enteredAt, new Date(now.getTime() - 36 * HOUR))))
      // Allowed in and never seen to come through, or a parcel to be kept here that was never written down. It has left the guard's list,
      // so nobody can end it any more, and for the family it would be on its way for ever.
      await s.db.update(visits).set({ status: 'cancelled', leftVia: 'system' }).where(and(inArray(visits.status, ['approved', 'leave_at_gate']), isNull(visits.enteredAt), isNull(visits.leftAt), lt(sql`coalesce(${visits.askedAt}, ${visits.createdAt})`, new Date(now.getTime() - AT_GATE_MS))))
    },
  },
  {
    /**
     * Reminds whoever lived in the flat when the parcel came. A landlord has nothing to collect, and the code is not for the next family.
     * Three days in a row, then once a week: what comes every day is soon not read any more.
     */
    name: 'gate.parcels',
    every: { dailyAt: '18:00' },
    run: async (s) => {
      const now = s.platform.now()
      const waiting = await s.db
        .select({
          courier: parcels.courier, pieces: parcels.pieces, code: parcels.code, unit: units.label, receivedAt: parcels.receivedAt, societyId: parcels.societyId, orgId: societies.orgId,
          userIds: sql<string[]>`array(select r.user_id from residents r where r.unit_id = ${parcels.unitId} and r.status = 'active' and r.lives_here and not r.child and r.user_id is not null and ${movedInAt} <= ${parcels.receivedAt})`,
        })
        .from(parcels)
        .innerJoin(units, eq(units.id, parcels.unitId))
        .innerJoin(societies, eq(societies.id, parcels.societyId))
        .where(and(eq(parcels.status, 'held'), lt(parcels.receivedAt, new Date(now.getTime() - DAY))))
        .limit(1000)
      for (const { orgId, societyId, userIds, receivedAt, ...p } of waiting) {
        const days = daysBetween(istDay(receivedAt), istDay(now))
        if (days <= 3 || days % 7 === 0) await notify(s, { orgId, societyId, to: { userIds }, kind: 'parcel_waits', params: { ...p, days }, link: '/resident/gate?tab=parcels', topic: 'parcels' })
      }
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
        const long = ago(visitorLogDays)
        // A child who went out alone is not a visitor, and goes the other way.
        const nobody = sql`case when kind = 'child_exit' then 'Child' else 'Visitor' end`
        // First the sentences that name them, because the visits say which name to look for. Who decided, and why, stays on record.
        await s.db.execute(sql`
          update audit_log set summary = case when action = 'gate.flag' then regexp_replace(regexp_replace(summary, ' the visit by .*$', ' the visit by a visitor was not theirs'), ' the child .*$', ' the child was not theirs')
            when v.kind = 'child_exit' then replace(replace(summary, ' let ' || v.name || ' out of ', ' let a child out of '), ' about ' || v.name || ': ', ' about a child: ')
            else replace(replace(summary, ' let ' || v.name || ' in to ', ' let a visitor in to '), ' about ' || v.name || ': ', ' about a visitor: ') end
          from visits v where audit_log.society_id = ${soc.id} and audit_log.entity = 'visit' and audit_log.entity_id = v.id and v.society_id = ${soc.id} and v.created_at < ${long.toISOString()}::timestamptz and (v.name <> ${nobody} or v.flag_note <> '')`)
        // The entry stays for the count; the person in it does not. Somebody the guard wrote down as "Visitor" had a phone as well.
        await s.db
          .update(visits)
          .set({ name: nobody, phone: null, vehicleNo: '', note: '', flagNote: '' })
          .where(and(eq(visits.societyId, soc.id), lt(visits.createdAt, long), or(ne(visits.name, nobody), isNotNull(visits.phone), ne(visits.vehicleNo, ''), ne(visits.note, ''), ne(visits.flagNote, ''))))
        await s.db
          .update(passes)
          .set({ name: 'Visitor', phone: null, vehicleNo: '', note: '' })
          .where(and(eq(passes.societyId, soc.id), lt(passes.validTo, long), or(ne(passes.name, 'Visitor'), isNotNull(passes.phone), ne(passes.vehicleNo, ''), ne(passes.note, ''))))
        await s.db.delete(notifications).where(and(eq(notifications.societyId, soc.id), inArray(notifications.kind, ['visit_inside', 'visit_overruled']), lt(notifications.createdAt, long)))
      }
      await s.db.delete(loginCodes).where(lt(loginCodes.createdAt, ago(2)))
      await s.db.delete(sessions).where(lt(sessions.expiresAt, now))
      // A phone keeps what it could not send for as long as it takes. After three days it is somebody's new decision.
      await s.db.delete(taps).where(lt(taps.at, ago(3)))
      await s.db.delete(notifications).where(lt(notifications.createdAt, ago(90)))
      await s.db.delete(auditLog).where(lt(auditLog.createdAt, ago(3 * 365)))
    },
  },
]
