import { sql } from 'drizzle-orm'
import { boolean, index, integer, jsonb, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'
import type { HelperKind, PassKind, SosKind, SosStatus, VisitKind, VisitStatus } from '@shared/visits'
import { at, createdAt, day, id } from './_shared'
import { societies, units, users } from './people'

/** Entry a resident arranged in advance. The guard types the code or scans it. */
export const passes = pgTable(
  'passes',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    createdBy: text().notNull().references(() => users.id),
    kind: text().$type<PassKind>().notNull(),
    name: text().notNull(),
    phone: text(),
    company: text().notNull().default(''),
    vehicleNo: text().notNull().default(''),
    code: text().notNull(),
    validFrom: at().notNull(),
    validTo: at().notNull(),
    maxUses: integer().notNull().default(1),
    uses: integer().notNull().default(0),
    dropAt: text({ enum: ['door', 'lobby', 'gate'] }).notNull().default('door'),
    note: text().notNull().default(''),
    status: text({ enum: ['active', 'used', 'cancelled'] }).notNull().default('active'),
    createdAt: createdAt(),
  },
  (t) => [index('passes_code').on(t.societyId, t.code), index('passes_unit').on(t.unitId, t.validTo)],
)

export const visits = pgTable(
  'visits',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    kind: text().$type<VisitKind>().notNull(),
    name: text().notNull(),
    phone: text(),
    company: text().notNull().default(''),
    vehicleNo: text().notNull().default(''),
    people: integer().notNull().default(1),
    photoId: text(),
    gate: text().notNull().default('Main gate'),
    passId: text().references(() => passes.id, { onDelete: 'set null' }),
    status: text().$type<VisitStatus>().notNull(),
    dropAt: text({ enum: ['door', 'lobby', 'gate'] }),
    note: text().notNull().default(''),
    guardId: text().references(() => users.id),
    askedAt: at(),
    /** When the current ring gives up. */
    ringUntil: at(),
    rings: integer().notNull().default(0),
    /** When a phone in the flat first showed the request: the guard sees this. */
    seenAt: at(),
    seenBy: text().references(() => users.id),
    decidedBy: text().references(() => users.id),
    decidedAt: at(),
    decidedVia: text({ enum: ['app', 'call', 'pass', 'override'] }),
    /** Why the guard let someone in without the flat's answer. Goes on the supervisor's review list. */
    overrideReason: text().notNull().default(''),
    /** The flat says this visit was not theirs. */
    flaggedAt: at(),
    flagNote: text().notNull().default(''),
    enteredAt: at(),
    leftAt: at(),
    /** `system` when the nightly job closed it: nobody saw them go through, or go again. */
    leftVia: text({ enum: ['guard', 'system'] }),
    createdAt: createdAt(),
  },
  (t) => [index('visits_society').on(t.societyId, t.createdAt), index('visits_unit').on(t.unitId, t.createdAt), index('visits_status').on(t.societyId, t.status), index('visits_pass').on(t.passId)],
)

/** House help, cooks, drivers: one person, many flats. */
export const helpers = pgTable(
  'helpers',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    phone: text().notNull().default(''),
    kind: text().$type<HelperKind>().notNull(),
    code: text().notNull(),
    photoId: text(),
    verifiedOn: day(),
    idLast4: text().notNull().default(''),
    status: text({ enum: ['active', 'blocked'] }).notNull().default('active'),
    blockedReason: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('helpers_code').on(t.societyId, t.code)],
)

export const helperUnits = pgTable(
  'helper_units',
  {
    id: id(),
    helperId: text().notNull().references(() => helpers.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    /** Usual arrival, `07:30`. */
    usualAt: text().notNull().default(''),
    rating: integer(),
    review: text().notNull().default(''),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('helper_units_one').on(t.helperId, t.unitId), index('helper_units_unit').on(t.unitId)],
)

export const helperLogs = pgTable(
  'helper_logs',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    helperId: text().notNull().references(() => helpers.id, { onDelete: 'cascade' }),
    day: day().notNull(),
    inAt: at().notNull(),
    outAt: at(),
    gate: text().notNull().default('Main gate'),
    guardId: text().references(() => users.id),
  },
  (t) => [index('helper_logs_day').on(t.societyId, t.day), index('helper_logs_helper').on(t.helperId, t.day)],
)

export const parcels = pgTable(
  'parcels',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    courier: text().notNull(),
    pieces: integer().notNull().default(1),
    note: text().notNull().default(''),
    photoId: text(),
    code: text().notNull(),
    status: text({ enum: ['held', 'collected', 'returned'] }).notNull().default('held'),
    receivedBy: text().references(() => users.id),
    receivedAt: createdAt(),
    collectedAt: at(),
    collectedBy: text().notNull().default(''),
  },
  (t) => [index('parcels_society').on(t.societyId, t.status), index('parcels_unit').on(t.unitId, t.receivedAt)],
)

export const checkpoints = pgTable('checkpoints', {
  id: id(),
  societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  place: text().notNull().default(''),
  /** What the printed QR at the spot says. */
  code: text().notNull(),
  sort: integer().notNull().default(0),
  active: boolean().notNull().default(true),
})

export const patrols = pgTable(
  'patrols',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    guardId: text().notNull().references(() => users.id),
    total: integer().notNull(),
    status: text({ enum: ['active', 'done', 'incomplete'] }).notNull().default('active'),
    startedAt: createdAt(),
    endedAt: at(),
    /** Names of the points that were not reached, as they were called that night. */
    missed: text().array().notNull().default([]),
    reason: text().notNull().default(''),
  },
  (t) => [index('patrols_society').on(t.societyId, t.startedAt), uniqueIndex('patrols_running').on(t.societyId, t.guardId).where(sql`status = 'active'`)],
)

export const patrolScans = pgTable(
  'patrol_scans',
  {
    id: id(),
    patrolId: text().notNull().references(() => patrols.id, { onDelete: 'cascade' }),
    checkpointId: text().notNull().references(() => checkpoints.id, { onDelete: 'cascade' }),
    ok: boolean().notNull().default(true),
    note: text().notNull().default(''),
    photoId: text(),
    at: createdAt(),
  },
  (t) => [uniqueIndex('patrol_scans_one').on(t.patrolId, t.checkpointId)],
)

/** The guard post's occurrence book, including the note one shift leaves for the next. */
export const logEntries = pgTable(
  'log_entries',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['note', 'handover', 'key_out', 'key_in', 'material_in', 'material_out', 'tanker'] }).notNull(),
    post: text().notNull().default('Main gate'),
    note: text().notNull(),
    /** Vehicle, litres, key name: whatever the kind calls for. */
    detail: jsonb().$type<Record<string, string>>(),
    byUserId: text().notNull().references(() => users.id),
    /** Set when the next shift has read a handover note. */
    ackBy: text().references(() => users.id),
    ackAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index('log_entries_society').on(t.societyId, t.createdAt)],
)

/** Permission for something bigger than a visit: moving, renovating, taking goods out. */
export const permits = pgTable(
  'permits',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['move_in', 'move_out', 'renovation', 'goods_out'] }).notNull(),
    fromDay: day().notNull(),
    toDay: day().notNull(),
    detail: text().notNull().default(''),
    contractor: text().notNull().default(''),
    contractorPhone: text().notNull().default(''),
    vehicleNo: text().notNull().default(''),
    workers: integer().notNull().default(0),
    code: text().notNull(),
    status: text({ enum: ['asked', 'approved', 'rejected', 'done', 'cancelled'] }).notNull().default('asked'),
    decisionNote: text().notNull().default(''),
    askedBy: text().notNull().references(() => users.id),
    decidedBy: text().references(() => users.id),
    decidedAt: at(),
    /** Who called it off. A family has to notice when the office takes back a yes. */
    cancelledBy: text({ enum: ['family', 'office'] }),
    createdAt: createdAt(),
  },
  (t) => [index('permits_society').on(t.societyId, t.fromDay), index('permits_unit').on(t.unitId)],
)

export const incidents = pgTable(
  'incidents',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['theft', 'dispute', 'damage', 'trespass', 'parking', 'fire', 'accident', 'other'] }).notNull(),
    severity: text({ enum: ['low', 'medium', 'high'] }).notNull().default('low'),
    title: text().notNull(),
    detail: text().notNull().default(''),
    place: text().notNull().default(''),
    photoId: text(),
    reportedBy: text().notNull().references(() => users.id),
    status: text({ enum: ['open', 'closed'] }).notNull().default('open'),
    resolution: text().notNull().default(''),
    closedBy: text().references(() => users.id),
    closedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index('incidents_society').on(t.societyId, t.createdAt)],
)

export const sosAlerts = pgTable(
  'sos_alerts',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().references(() => units.id, { onDelete: 'set null' }),
    /**
     * Where help is to go, in words and as it was at the press: the flat, the post, or the flat they say is theirs. Empty when nothing
     * closer than the society was known. People are on their way there, so it must not change with what the office writes down meanwhile.
     */
    place: text().notNull().default(''),
    /** They say they live there, and the office had not approved them yet. */
    unconfirmed: boolean().notNull().default(false),
    userId: text().notNull().references(() => users.id),
    kind: text().$type<SosKind>().notNull(),
    drill: boolean().notNull().default(false),
    /** How often a press has rung the phones. With 0 it has so far only been seen on the screens. */
    rings: integer().notNull().default(1),
    note: text().notNull().default(''),
    status: text().$type<SosStatus>().notNull().default('active'),
    ackBy: text().references(() => users.id),
    ackAt: at(),
    /** Had said that they go, and then could not. Whoever waits has to be told so for as long as nobody else goes. */
    backBy: text().references(() => users.id),
    endedBy: text().references(() => users.id),
    endedAt: at(),
    outcome: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('sos_society').on(t.societyId, t.createdAt)],
)

/** The daily "I'm fine" tap for residents living alone, mostly in senior-living societies. */
export const wellbeingChecks = pgTable(
  'wellbeing_checks',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    residentId: text().notNull(),
    day: day().notNull(),
    via: text({ enum: ['app', 'call', 'visit'] }).notNull().default('app'),
    byUserId: text().references(() => users.id),
    note: text().notNull().default(''),
    at: createdAt(),
  },
  (t) => [uniqueIndex('wellbeing_one').on(t.residentId, t.day), index('wellbeing_day').on(t.societyId, t.day)],
)
