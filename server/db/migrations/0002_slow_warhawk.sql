ALTER TABLE "readings" ALTER COLUMN "value" SET DATA TYPE double precision;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN "via_link" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "patrols" ADD COLUMN "missed" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "patrols" ADD COLUMN "reason" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "compliances" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leaves" ADD COLUMN "decision_note" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "patrols_running" ON "patrols" USING btree ("society_id","guard_id") WHERE status = 'active';--> statement-breakpoint
CREATE UNIQUE INDEX "work_orders_once" ON "work_orders" USING btree ("plan_id","due_on");