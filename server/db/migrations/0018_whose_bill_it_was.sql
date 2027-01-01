ALTER TABLE "invoices" ADD COLUMN "billed_to" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD COLUMN "paid_by" text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Until now bills and receipts were shown with the name of whoever is in the flat today. Those that are out get the name of whoever the flat's bills went to on their day.
UPDATE "invoices" SET "billed_to" = coalesce((
  SELECT r."name" FROM "residents" r
  WHERE r."unit_id" = "invoices"."unit_id" AND r."status" <> 'pending' AND NOT r."child"
    AND CASE WHEN r."moved_in_on" IS NULL THEN r."created_at" <= "invoices"."created_at" ELSE r."moved_in_on" <= "invoices"."issued_on" END
    AND (r."status" = 'active' OR r."moved_out_on" >= "invoices"."issued_on")
  ORDER BY (r."relation" = 'owner') DESC, (r."created_at" <= "invoices"."created_at") DESC, r."primary" DESC, r."created_at", r."id"
  LIMIT 1
), '');--> statement-breakpoint
UPDATE "payments" SET "paid_by" = coalesce((SELECT u."name" FROM "users" u WHERE u."id" = "payments"."submitted_by"), (
  SELECT r."name" FROM "residents" r
  WHERE r."unit_id" = "payments"."unit_id" AND r."status" <> 'pending' AND NOT r."child"
    AND CASE WHEN r."moved_in_on" IS NULL THEN r."created_at" <= "payments"."created_at" ELSE r."moved_in_on" <= "payments"."paid_on" END
    AND (r."status" = 'active' OR r."moved_out_on" >= "payments"."paid_on")
  ORDER BY (r."relation" = 'owner') DESC, (r."created_at" <= "payments"."created_at") DESC, r."primary" DESC, r."created_at", r."id"
  LIMIT 1
), '');
