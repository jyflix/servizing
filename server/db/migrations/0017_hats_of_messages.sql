ALTER TABLE "notifications" ADD COLUMN "hats" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
CREATE INDEX "visits_pass" ON "visits" USING btree ("pass_id");