import { boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, text, unique, uniqueIndex } from 'drizzle-orm/pg-core'
import type { Role } from '@shared/roles'
import type { CheckItem, CheckResult } from '@shared/settings'
import type { Priority, TicketSource, TicketStatus } from '@shared/tickets'
import { at, createdAt, day, id } from './_shared'
import { societies, units, users } from './people'

export const vendors = pgTable('vendors', {
  id: id(),
  societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
  name: text().notNull(),
  service: text().notNull(),
  contact: text().notNull().default(''),
  phone: text().notNull().default(''),
  contractFrom: day(),
  contractTo: day(),
  yearlyPaise: integer().notNull().default(0),
  note: text().notNull().default(''),
  /** No longer used, but its history is. */
  archivedAt: at(),
  createdAt: createdAt(),
})

/** Lifts, pumps, generators, panels: anything with a service history. */
export const assets = pgTable(
  'assets',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    kind: text({ enum: ['lift', 'dg', 'pump', 'stp', 'wtp', 'transformer', 'panel', 'fire', 'pool', 'cctv', 'gate', 'solar', 'hvac', 'other'] }).notNull(),
    place: text().notNull().default(''),
    make: text().notNull().default(''),
    model: text().notNull().default(''),
    serial: text().notNull().default(''),
    installedOn: day(),
    warrantyTill: day(),
    vendorId: text().references(() => vendors.id, { onDelete: 'set null' }),
    code: text().notNull(),
    status: text({ enum: ['running', 'attention', 'down'] }).notNull().default('running'),
    note: text().notNull().default(''),
    /** Taken out or replaced. Its history stays; its checks stop. */
    archivedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('assets_code').on(t.societyId, t.code)],
)

export const tickets = pgTable(
  'tickets',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    /** Counts up from 1 in each society. */
    number: integer().notNull(),
    /** Null for common-area work. */
    unitId: text().references(() => units.id, { onDelete: 'set null' }),
    place: text().notNull().default(''),
    category: text().notNull(),
    sub: text().notNull().default(''),
    title: text().notNull(),
    detail: text().notNull().default(''),
    priority: text().$type<Priority>().notNull().default('normal'),
    status: text().$type<TicketStatus>().notNull().default('new'),
    source: text().$type<TicketSource>().notNull().default('app'),
    raisedBy: text().notNull().references(() => users.id),
    contactName: text().notNull().default(''),
    contactPhone: text().notNull().default(''),
    assigneeId: text().references(() => users.id, { onDelete: 'set null' }),
    assetId: text().references(() => assets.id, { onDelete: 'set null' }),
    /** When the resident wants someone to come. */
    slotFrom: at(),
    slotTo: at(),
    respondBy: at().notNull(),
    resolveBy: at().notNull(),
    respondedAt: at(),
    startedAt: at(),
    heldAt: at(),
    heldMs: integer().notNull().default(0),
    holdReason: text().notNull().default(''),
    resolvedAt: at(),
    closedAt: at(),
    escalation: integer().notNull().default(0),
    /** Times someone started work. One visit and no reopening is a first-visit fix. */
    visits: integer().notNull().default(0),
    /** The builder's responsibility under the five-year defect period, not maintenance. */
    defect: boolean().notNull().default(false),
    /** The resident reads this out when the work is really done. */
    closeCode: text().notNull(),
    closedWithCode: boolean().notNull().default(false),
    fixNote: text().notNull().default(''),
    rating: integer(),
    ratingNote: text().notNull().default(''),
    reopens: integer().notNull().default(0),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique('tickets_number').on(t.societyId, t.number),
    index('tickets_status').on(t.societyId, t.status),
    index('tickets_created').on(t.societyId, t.createdAt),
    index('tickets_unit').on(t.unitId),
    index('tickets_assignee').on(t.assigneeId, t.status),
  ],
)

export const ticketEvents = pgTable(
  'ticket_events',
  {
    id: id(),
    ticketId: text().notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    actorId: text().references(() => users.id, { onDelete: 'set null' }),
    actorRole: text().$type<Role | 'system'>().notNull(),
    kind: text({
      enum: ['created', 'assigned', 'accepted', 'declined', 'on_the_way', 'started', 'held', 'resumed', 'resolved', 'closed', 'reopened', 'cancelled', 'comment', 'photo', 'part', 'priority', 'escalated', 'rated', 'reminded'],
    }).notNull(),
    note: text().notNull().default(''),
    data: jsonb().$type<Record<string, unknown>>(),
    /** Staff-only when true. */
    internal: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_events_ticket').on(t.ticketId, t.createdAt)],
)

export const ticketPhotos = pgTable(
  'ticket_photos',
  {
    id: id(),
    ticketId: text().notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    fileId: text().notNull(),
    stage: text({ enum: ['issue', 'before', 'after'] }).notNull(),
    byUserId: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('ticket_photos_ticket').on(t.ticketId)],
)

/** Neighbours who said "me too" on a common-area complaint. */
export const ticketFollowers = pgTable(
  'ticket_followers',
  {
    ticketId: text().notNull().references(() => tickets.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.ticketId, t.userId] })],
)

export const stockItems = pgTable(
  'stock_items',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    category: text().notNull().default('general'),
    unit: text().notNull().default('pc'),
    qty: integer().notNull().default(0),
    reorderAt: integer().notNull().default(0),
    pricePaise: integer().notNull().default(0),
    /** No longer kept in the store. What happened to it stays on record. */
    archivedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('stock_items_name').on(t.societyId, t.name)],
)

export const stockMoves = pgTable(
  'stock_moves',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    itemId: text().notNull().references(() => stockItems.id, { onDelete: 'cascade' }),
    delta: integer().notNull(),
    reason: text({ enum: ['used', 'given', 'bought', 'returned', 'corrected'] }).notNull(),
    ticketId: text().references(() => tickets.id, { onDelete: 'set null' }),
    workOrderId: text(),
    byUserId: text().references(() => users.id, { onDelete: 'set null' }),
    note: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('stock_moves_item').on(t.itemId, t.createdAt), index('stock_moves_ticket').on(t.ticketId)],
)

/** A repeating service: what, how often, and what to tick off. */
export const upkeepPlans = pgTable(
  'upkeep_plans',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    assetId: text().references(() => assets.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    everyDays: integer().notNull(),
    skill: text().notNull().default('multi_skill'),
    checklist: jsonb().$type<CheckItem[]>().notNull(),
    assigneeId: text().references(() => users.id, { onDelete: 'set null' }),
    nextOn: day().notNull(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [index('upkeep_plans_next').on(t.societyId, t.nextOn)],
)

export const workOrders = pgTable(
  'work_orders',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    planId: text().references(() => upkeepPlans.id, { onDelete: 'set null' }),
    assetId: text().references(() => assets.id, { onDelete: 'set null' }),
    title: text().notNull(),
    dueOn: day().notNull(),
    checklist: jsonb().$type<CheckItem[]>().notNull(),
    results: jsonb().$type<CheckResult[]>().notNull().default([]),
    assigneeId: text().references(() => users.id, { onDelete: 'set null' }),
    status: text({ enum: ['due', 'in_progress', 'done', 'skipped'] }).notNull().default('due'),
    startedAt: at(),
    doneAt: at(),
    note: text().notNull().default(''),
    photoId: text(),
    /** Somebody stood before a locked door. The check stays open and waits for the supervisor. Empty again once it is started or put back. */
    handedBackBy: text().references(() => users.id, { onDelete: 'set null' }),
    handedBackAt: at(),
    handedBackReason: text().notNull().default(''),
    /** The complaint its answers have raised. */
    ticketId: text().references(() => tickets.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('work_orders_due').on(t.societyId, t.dueOn), index('work_orders_assignee').on(t.assigneeId, t.status), uniqueIndex('work_orders_once').on(t.planId, t.dueOn)],
)

/** Licences and certificates that lapse: lift licence, fire NOC, STP consent. */
export const compliances = pgTable('compliances', {
  id: id(),
  societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
  title: text().notNull(),
  authority: text().notNull().default(''),
  number: text().notNull().default(''),
  issuedOn: day(),
  expiresOn: day().notNull(),
  fileId: text(),
  note: text().notNull().default(''),
  /** Does not apply any more, so it must not warn anyone. */
  archivedAt: at(),
  createdAt: createdAt(),
})

/** The plant-room log book. */
export const readings = pgTable(
  'readings',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['grid_kwh', 'dg_hours', 'diesel_l', 'water_kl', 'tankers', 'tank_pct', 'chlorine_ppm', 'stp_kl', 'solar_kwh'] }).notNull(),
    day: day().notNull(),
    value: doublePrecision().notNull(),
    byUserId: text().references(() => users.id, { onDelete: 'set null' }),
    note: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('readings_one').on(t.societyId, t.kind, t.day)],
)

export const attendance = pgTable(
  'attendance',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: day().notNull(),
    inAt: at(),
    outAt: at(),
    /** Metres from the society when punching in; null when location was not shared. */
    metres: integer(),
    status: text({ enum: ['present', 'late', 'half_day', 'leave', 'absent', 'week_off'] }).notNull(),
    note: text().notNull().default(''),
    byUserId: text().references(() => users.id, { onDelete: 'set null' }),
  },
  (t) => [uniqueIndex('attendance_one').on(t.societyId, t.userId, t.day), index('attendance_day').on(t.societyId, t.day)],
)

export const roster = pgTable(
  'roster',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: day().notNull(),
    shift: text({ enum: ['A', 'B', 'C', 'G', 'OFF'] }).notNull(),
    post: text().notNull().default(''),
  },
  (t) => [uniqueIndex('roster_one').on(t.societyId, t.userId, t.day)],
)

export const leaves = pgTable(
  'leaves',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    fromDay: day().notNull(),
    toDay: day().notNull(),
    reason: text().notNull(),
    status: text({ enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: at(),
    decisionNote: text().notNull().default(''),
    createdAt: createdAt(),
  },
  (t) => [index('leaves_society').on(t.societyId, t.status)],
)
