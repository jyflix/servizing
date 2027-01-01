import { sql } from 'drizzle-orm'
import { boolean, index, integer, jsonb, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core'
import type { Role } from '@shared/roles'
import type { GateRules, NotifyPrefs, SocietySettings } from '@shared/settings'
import { at, bytea, createdAt, day, id } from './_shared'

/** The builder or management company. Everything below belongs to exactly one. */
export const orgs = pgTable('orgs', {
  id: id(),
  name: text().notNull(),
  createdAt: createdAt(),
})

export const societies = pgTable(
  'societies',
  {
    id: id(),
    orgId: text().notNull().references(() => orgs.id),
    code: text().notNull(),
    name: text().notNull(),
    kind: text({ enum: ['family', 'senior', 'premium'] }).notNull().default('family'),
    /** The tree that gives the society its colour and its place in the skyline. */
    tree: text().notNull().default('neem'),
    city: text().notNull(),
    state: text().notNull().default(''),
    address: text().notNull().default(''),
    pincode: text().notNull().default(''),
    status: text({ enum: ['onboarding', 'live'] }).notNull().default('onboarding'),
    settings: jsonb().$type<SocietySettings>().notNull(),
    liveOn: day(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('societies_code').on(t.orgId, t.code)],
)

export const towers = pgTable(
  'towers',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    floors: integer().notNull(),
    perFloor: integer().notNull(),
    sort: integer().notNull().default(0),
  },
  (t) => [uniqueIndex('towers_name').on(t.societyId, t.name)],
)

export const units = pgTable(
  'units',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    towerId: text().notNull().references(() => towers.id, { onDelete: 'cascade' }),
    floor: integer().notNull(),
    /** 1-based place on the floor, left to right. */
    place: integer().notNull(),
    number: text().notNull(),
    /** What people call it: `B-904`. */
    label: text().notNull(),
    layout: text().notNull().default('2 BHK'),
    areaSqft: integer().notNull().default(1000),
    occupancy: text({ enum: ['owner', 'tenant', 'vacant'] }).notNull().default('vacant'),
    /** What the flat wants done without being asked each time. */
    gateRules: jsonb().$type<GateRules>(),
    /** A landline or an elder's phone, for homes where nobody uses the app. */
    homePhone: text().notNull().default(''),
    /** The guard should phone this flat rather than wait for the app. */
    callFirst: boolean().notNull().default(false),
    handedOverOn: day(),
    /** When the last household was gone. Nothing from before that is for those who live here now, whatever day the office writes down for them. */
    lastLeftAt: at(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('units_label').on(t.societyId, t.label), index('units_tower').on(t.towerId)],
)

export const users = pgTable('users', {
  id: id(),
  /** Ten digits, no country code. */
  phone: text().notNull().unique(),
  name: text().notNull(),
  email: text(),
  lang: text({ enum: ['en', 'hi'] }).notNull().default('en'),
  largeText: boolean().notNull().default(false),
  photoId: text(),
  pinHash: text(),
  prefs: jsonb().$type<NotifyPrefs>(),
  createdAt: createdAt(),
  lastSeenAt: at(),
})

export const memberships = pgTable(
  'memberships',
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    orgId: text().notNull().references(() => orgs.id),
    /** Null for head office, who can enter every society in the organisation. */
    societyId: text().references(() => societies.id, { onDelete: 'cascade' }),
    role: text().$type<Role>().notNull(),
    title: text().notNull().default(''),
    skills: text().array().notNull().default([]),
    shift: text({ enum: ['A', 'B', 'C', 'G'] }).notNull().default('G'),
    post: text().notNull().default(''),
    /** A resident who also sits on the managing committee. */
    committee: boolean().notNull().default(false),
    status: text({ enum: ['active', 'suspended'] }).notNull().default('active'),
    createdAt: createdAt(),
  },
  (t) => [unique('memberships_one').on(t.userId, t.orgId, t.societyId, t.role).nullsNotDistinct(), index('memberships_society').on(t.societyId, t.role)],
)

/** People living in a flat, with or without a phone of their own. */
export const residents = pgTable(
  'residents',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    userId: text().references(() => users.id, { onDelete: 'set null' }),
    name: text().notNull(),
    phone: text(),
    relation: text({ enum: ['owner', 'tenant', 'family'] }).notNull(),
    primary: boolean().notNull().default(false),
    child: boolean().notNull().default(false),
    senior: boolean().notNull().default(false),
    /** Neighbours find them by name. Nobody is on the list until they say so themselves. */
    inDirectory: boolean().notNull().default(false),
    /** False for an owner who has let the flat. They keep the bills; the gate is the tenant's business. */
    livesHere: boolean().notNull().default(true),
    status: text({ enum: ['active', 'pending', 'moved_out'] }).notNull().default('active'),
    movedInOn: day(),
    movedOutOn: day(),
    /** When the gate began to ring them, if that was later than being added: an owner has come back to a flat they had let. */
    livesSince: at(),
    createdAt: createdAt(),
  },
  (t) => [
    index('residents_unit').on(t.unitId),
    index('residents_user').on(t.userId),
    index('residents_society').on(t.societyId, t.status),
    /** One account is in one flat once, however often they ask. Those who left may come back. */
    uniqueIndex('residents_one_each').on(t.unitId, t.userId).where(sql`status <> 'moved_out'`),
  ],
)

export const vehicles = pgTable(
  'vehicles',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['car', 'bike', 'scooter', 'cycle'] }).notNull(),
    number: text().notNull(),
    model: text().notNull().default(''),
    colour: text().notNull().default(''),
    slot: text().notNull().default(''),
    electric: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('vehicles_unit').on(t.unitId), index('vehicles_number').on(t.societyId, t.number)],
)

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the bearer token. The token itself is never stored. */
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    membershipId: text().references(() => memberships.id, { onDelete: 'set null' }),
    /** Opened with a joining link, which somebody else has also held. It stays in the one role the link was for. */
    viaLink: boolean().notNull().default(false),
    userAgent: text().notNull().default(''),
    createdAt: createdAt(),
    lastSeenAt: createdAt(),
    expiresAt: at().notNull(),
  },
  (t) => [index('sessions_user').on(t.userId)],
)

export const loginCodes = pgTable(
  'login_codes',
  {
    id: id(),
    phone: text().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: at().notNull(),
    usedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index('login_codes_phone').on(t.phone, t.createdAt)],
)

/** One-tap joining links, shared over WhatsApp by the office. */
export const invites = pgTable('invites', {
  id: id(),
  tokenHash: text().notNull().unique(),
  userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  membershipId: text().notNull().references(() => memberships.id, { onDelete: 'cascade' }),
  createdBy: text().references(() => users.id, { onDelete: 'set null' }),
  expiresAt: at().notNull(),
  usedAt: at(),
  createdAt: createdAt(),
})

/** Photos and documents. Small enough (client-compressed) to live beside the data they belong to. */
export const files = pgTable(
  'files',
  {
    id: id(),
    orgId: text().references(() => orgs.id),
    societyId: text().references(() => societies.id, { onDelete: 'cascade' }),
    ownerId: text().references(() => users.id, { onDelete: 'set null' }),
    kind: text({ enum: ['ticket', 'visitor', 'parcel', 'helper', 'avatar', 'document', 'bill', 'payment', 'patrol', 'incident', 'upkeep'] }).notNull(),
    name: text().notNull().default(''),
    mime: text().notNull(),
    size: integer().notNull(),
    bytes: bytea().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('files_retention').on(t.kind, t.createdAt)],
)

export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    societyId: text().references(() => societies.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    title: text().notNull(),
    body: text().notNull().default(''),
    link: text().notNull().default(''),
    /** In which of their roles it opens. It is kept for everybody, because the second role can come later. */
    hats: text().array().notNull().default([]),
    data: jsonb().$type<Record<string, unknown>>(),
    readAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user').on(t.userId, t.createdAt)],
)

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: id(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    /** The sign-in it came with. When that ends, by hand or because nobody opened the app for so long, the phone rings no more. */
    sessionId: text().references(() => sessions.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [index('push_user').on(t.userId), index('push_session').on(t.sessionId)],
)

export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    orgId: text().notNull(),
    societyId: text(),
    actorId: text(),
    actorRole: text().$type<Role | 'system'>().notNull(),
    action: text().notNull(),
    entity: text().notNull(),
    entityId: text(),
    summary: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [index('audit_society').on(t.societyId, t.createdAt), index('audit_org').on(t.orgId, t.createdAt)],
)

/** Small server-side facts: push keys, demo clock, scheduler bookmarks. */
export const appState = pgTable('app_state', {
  key: text().primaryKey(),
  value: jsonb().$type<unknown>().notNull(),
  updatedAt: createdAt(),
})

/** Changes that phones have asked for in the last days, so that none is made twice. See `server/core/once.ts`. */
export const taps = pgTable('taps', {
  key: text().primaryKey(),
  at: createdAt(),
  /** Locked with the number of the tap, which is not kept here. Empty while the change is still being made. */
  answer: bytea(),
})
