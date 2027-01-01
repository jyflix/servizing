import { boolean, doublePrecision, index, integer, jsonb, pgTable, text, unique } from 'drizzle-orm/pg-core'
import type { InvoiceLine } from '@shared/billing'
import { at, createdAt, day, id } from './_shared'
import { societies, units, users } from './people'
import { vendors } from './service'

export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    number: text().notNull(),
    /** `2026-12` for the monthly bill; a slug such as `extra-…` for one-off charges. */
    period: text().notNull(),
    title: text().notNull(),
    issuedOn: day().notNull(),
    dueOn: day().notNull(),
    /** Whoever the flat's bills went to on that day. A flat changes hands and its old bills do not. Empty when nobody was on record. */
    billedTo: text().notNull().default(''),
    lines: jsonb().$type<InvoiceLine[]>().notNull(),
    subtotalPaise: integer().notNull(),
    gstPaise: integer().notNull().default(0),
    /** Interest added after the due date. Recomputed daily until paid. */
    latePaise: integer().notNull().default(0),
    /** The interest that applied when this bill went out. A later rise does not reach back to it. A cut does, and the next night writes it down here. */
    lateMonthlyPct: doublePrecision(),
    totalPaise: integer().notNull(),
    paidPaise: integer().notNull().default(0),
    status: text({ enum: ['due', 'part_paid', 'paid', 'void'] }).notNull().default('due'),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [
    unique('invoices_period').on(t.societyId, t.unitId, t.period),
    unique('invoices_number').on(t.societyId, t.number),
    index('invoices_status').on(t.societyId, t.status),
    index('invoices_unit').on(t.unitId, t.issuedOn),
  ],
)

export const payments = pgTable(
  'payments',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    amountPaise: integer().notNull(),
    method: text({ enum: ['upi', 'bank', 'card', 'cash', 'cheque'] }).notNull(),
    /** UPI transaction id, cheque number or bank reference. */
    reference: text().notNull().default(''),
    /** `submitted` is a resident's claim; only `confirmed` money counts. */
    status: text({ enum: ['submitted', 'confirmed', 'rejected'] }).notNull(),
    receiptNo: text(),
    paidOn: day().notNull(),
    /** Who the receipt is made out to, by the name they had then. Empty when nobody was on record. */
    paidBy: text().notNull().default(''),
    submittedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: at(),
    note: text().notNull().default(''),
    /** A picture of the payment, from the resident who made it. */
    photoId: text(),
    createdAt: createdAt(),
  },
  (t) => [index('payments_society').on(t.societyId, t.status, t.paidOn), index('payments_unit').on(t.unitId, t.paidOn)],
)

/** One-off amounts waiting for the flat's next bill: parts and labour from a job, a hall booking, a fine. */
export const charges = pgTable(
  'charges',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    unitId: text().notNull().references(() => units.id, { onDelete: 'cascade' }),
    source: text({ enum: ['ticket', 'booking', 'fine', 'other'] }).notNull(),
    sourceId: text(),
    label: text().notNull(),
    amountPaise: integer().notNull(),
    taxable: boolean().notNull().default(true),
    /** Set once it lands on a bill. */
    invoiceId: text().references(() => invoices.id, { onDelete: 'set null' }),
    waivedAt: at(),
    waivedBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (t) => [index('charges_unit').on(t.unitId, t.invoiceId), index('charges_source').on(t.sourceId)],
)

/** Every change to the society's rates, so nobody is surprised by a bigger bill. */
export const rateChanges = pgTable('rate_changes', {
  id: id(),
  societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
  effectiveOn: day().notNull(),
  beforePaisePerSqft: integer().notNull(),
  afterPaisePerSqft: integer().notNull(),
  reason: text().notNull(),
  /** Needed when the rise is above the yearly cap. */
  consentNote: text().notNull().default(''),
  createdBy: text().references(() => users.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
})

/** How a confirmed payment was spread over bills. The remainder is the flat's advance. */
export const allocations = pgTable(
  'allocations',
  {
    id: id(),
    paymentId: text().notNull().references(() => payments.id, { onDelete: 'cascade' }),
    invoiceId: text().notNull().references(() => invoices.id, { onDelete: 'cascade' }),
    amountPaise: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('allocations_payment').on(t.paymentId), index('allocations_invoice').on(t.invoiceId)],
)

export const expenses = pgTable(
  'expenses',
  {
    id: id(),
    societyId: text().notNull().references(() => societies.id, { onDelete: 'cascade' }),
    category: text({ enum: ['staff', 'security', 'housekeeping', 'electricity', 'diesel', 'water', 'repairs', 'amc', 'garden', 'events', 'admin', 'other'] }).notNull(),
    title: text().notNull(),
    vendorId: text().references(() => vendors.id, { onDelete: 'set null' }),
    amountPaise: integer().notNull(),
    on: day().notNull(),
    status: text({ enum: ['pending', 'approved', 'rejected', 'paid'] }).notNull().default('pending'),
    billFileId: text(),
    note: text().notNull().default(''),
    createdBy: text().notNull().references(() => users.id),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index('expenses_society').on(t.societyId, t.on)],
)

/** Gapless per-society counters for bill, receipt and complaint numbers. */
export const counters = pgTable('counters', {
  /** `<societyId>:<what>:<year>` */
  key: text().primaryKey(),
  value: integer().notNull(),
})
