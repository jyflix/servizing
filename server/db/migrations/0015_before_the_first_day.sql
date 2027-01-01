ALTER TABLE "residents" ADD COLUMN "lives_since" timestamp with time zone;--> statement-breakpoint
-- An owner who had come back to a flat they had let keeps the day of their return. Those whose day is still to come are here since they were added.
UPDATE "residents" SET "lives_since" = ("moved_in_on" || 'T00:00:00+05:30')::timestamptz WHERE "lives_here" AND "moved_in_on" <= to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AND ("moved_in_on" || 'T00:00:00+05:30')::timestamptz > "created_at";
