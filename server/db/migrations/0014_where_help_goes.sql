ALTER TABLE "sos_alerts" ADD COLUMN "place" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD COLUMN "unconfirmed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "sos_alerts" ADD COLUMN "rings" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
-- Until now this was worked out each time somebody looked at an alert, from the post and the flats of that day. For the old ones that is the best there is.
UPDATE "sos_alerts" a SET "place" = coalesce((SELECT u."label" FROM "units" u WHERE u."id" = a."unit_id"), (SELECT m."post" FROM "memberships" m WHERE m."user_id" = a."user_id" AND m."society_id" = a."society_id" AND m."role" <> 'resident' AND m."post" <> '' LIMIT 1), '');--> statement-breakpoint
UPDATE "sos_alerts" a SET "place" = u."label", "unconfirmed" = true FROM "residents" r JOIN "units" u ON u."id" = r."unit_id" WHERE a."place" = '' AND r."user_id" = a."user_id" AND r."society_id" = a."society_id" AND r."status" = 'pending';
