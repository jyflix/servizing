import { boolean, index, integer, jsonb, pgTable, primaryKey, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { at, createdAt, day, id } from './_shared'
import { orgs, societies, towers, units, users } from './people'

export const notices = pgTable(
  'notices',
  {
    id: id(),
    orgId: text().notNull().references(() => orgs.id),
    /** Null when head office sends it to every society. */
    societyId: text().references(() => societies.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['general', 'maintenance', 'urgent', 'event', 'meeting'] }).notNull(),
    title: text().notNull(),
    body: text().notNull(),
    audience: text({ enum: ['everyone', 'residents', 'owners', 'tenants', 'staff'] }).notNull().default('residents'),
    towerId: text().references(() => towers.id, { onDelete: 'set null' }),
    pinned: boolean().notNull().default(false),
    needsAck: boolean().notNull().default(false),
    /** Set for events and meetings. */
    startsAt: at(),
    venue: text().notNull().default(''),
    rsvp: boolean().notNull().default(false),
    fileId: text(),
    expiresAt: at(),
    createdBy: text().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('notices_society').on(t.societyId, t.createdAt), index('notices_org').on(t.orgId, t.createdAt)],
)

export const noticeReads = pgTable(
  'notice_reads',
  {
    noticeId: text().notNull().references(() => notices.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    readAt: createdAt(),
    ackAt: at(),
    rsvp: text({ enum: ['yes', 'no'] }),
    people: integer().notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.noticeId, t.userId] })],
)

export const polls = pgTable(
  'polls',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    question: text().notNull(),
    detail: text().notNull().default(''),
    options: jsonb().$type<{ id: string; label: string }[]>().notNull(),
    /** Resolutions are for owners; everyday polls are for everyone. Always one vote per flat. */
    ownersOnly: boolean().notNull().default(false),
    hideUntilClosed: boolean().notNull().default(false),
    closesAt: at().notNull(),
    createdBy: text().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('polls_society').on(t.societyId, t.closesAt)],
)

export const pollVotes = pgTable(
  'poll_votes',
  {
    pollId: text().notNull().references(() => polls.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id),
    optionId: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.pollId, t.unitId] })],
)

export const amenities = pgTable(
  'amenities',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: text({ enum: ['pool', 'gym', 'badminton', 'tennis', 'squash', 'table_tennis', 'basketball', 'clubhouse', 'hall', 'guest_room', 'theatre', 'yoga', 'bbq', 'library'] }).notNull(),
    place: text().notNull().default(''),
    /** How many people (shared) or how many bookings at once (private) a slot can take. */
    capacity: integer().notNull().default(1),
    /** Shared: strangers can hold the same slot, up to capacity. Private: one booking takes it. */
    shared: boolean().notNull().default(false),
    slotMinutes: integer().notNull().default(60),
    opensAt: text().notNull().default('06:00'),
    closesAt: text().notNull().default('22:00'),
    pricePaise: integer().notNull().default(0),
    weeklyLimit: integer().notNull().default(4),
    advanceDays: integer().notNull().default(7),
    needsApproval: boolean().notNull().default(false),
    rules: text().array().notNull().default([]),
    status: text({ enum: ['open', 'closed'] }).notNull().default('open'),
    closedNote: text().notNull().default(''),
    sort: integer().notNull().default(0),
  },
  (t) => [index('amenities_society').on(t.societyId)],
)

export const bookings = pgTable(
  'bookings',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    amenityId: text().notNull().references(() => amenities.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id),
    startsAt: at().notNull(),
    endsAt: at().notNull(),
    people: integer().notNull().default(1),
    status: text({ enum: ['confirmed', 'pending', 'cancelled', 'rejected'] }).notNull(),
    amountPaise: integer().notNull().default(0),
    note: text().notNull().default(''),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('bookings_amenity').on(t.amenityId, t.startsAt), index('bookings_unit').on(t.unitId, t.startsAt), index('bookings_society').on(t.societyId, t.startsAt)],
)

export const documents = pgTable(
  'documents',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    category: text({ enum: ['rules', 'minutes', 'accounts', 'certificates', 'forms', 'other'] }).notNull(),
    fileId: text().notNull(),
    audience: text({ enum: ['everyone', 'residents', 'owners', 'staff'] }).notNull().default('residents'),
    createdBy: text().notNull().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [index('documents_society').on(t.societyId)],
)

/** Handing a new flat to its buyer: from ninety days before possession to thirty days after. */
export const handovers = pgTable(
  'handovers',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().unique().references(() => units.id, { onDelete: 'cascade' }),
    ownerName: text().notNull(),
    ownerPhone: text().notNull().default(''),
    possessionOn: day().notNull(),
    /** Step key to the day it was done. */
    steps: jsonb().$type<Record<string, string>>().notNull().default({}),
    note: text().notNull().default(''),
    completedOn: day(),
    createdAt: createdAt(),
  },
  (t) => [index('handovers_society').on(t.societyId, t.possessionOn)],
)

/** The quarterly "would you recommend living here?" score, 0 to 10. */
export const pulses = pgTable(
  'pulses',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** `2026-Q4` */
    quarter: text().notNull(),
    score: integer().notNull(),
    comment: text().notNull().default(''),
    /** Set when the office has called back an unhappy resident. */
    followedUpBy: text().references(() => users.id, { onDelete: 'set null' }),
    followedUpAt: at(),
    /** What they said when called back. */
    followUpNote: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('pulses_one').on(t.societyId, t.userId, t.quarter)],
)

/** Thank-you cards from residents to the people who look after the place. */
export const kudos = pgTable(
  'kudos',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    toUserId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    fromUserId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    ticketId: text(),
    kind: text({ enum: ['quick', 'polite', 'neat', 'extra_mile'] }).notNull(),
    note: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('kudos_to').on(t.toUserId, t.createdAt)],
)
