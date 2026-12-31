-- Until 0010 everybody was put on the neighbours' list without being asked. Whoever was added before then is taken off it, and can say yes with one tap.
UPDATE "residents" SET "in_directory" = false WHERE "created_at" < (SELECT "applied_at" FROM "_migrations" WHERE "id" = '0010_colorful_vanisher');
