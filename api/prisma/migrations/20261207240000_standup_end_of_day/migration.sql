-- The first standup form asked "yesterday" (the items) and "today" (the plan). It now asks for the day's work only.
-- Updates written with that form (live since 2026-12-07 14:14 UTC) are moved to match: the "yesterday" lines go to the
-- day before, and the "today" text becomes that day's work. Nothing is deleted; blockers stay where they are.
CREATE TEMP TABLE "_old_standups" AS
SELECT "id", "userId", "date", "plan", "createdAt" FROM "DailyUpdate"
WHERE "createdAt" >= TIMESTAMP '2026-12-07 14:14:00' AND "plan" IS NOT NULL;

-- A record for the day before, where there is none.
INSERT INTO "DailyUpdate" ("id", "userId", "date", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, o."userId", o."date" - 1, o."createdAt", o."createdAt"
FROM "_old_standups" o
WHERE EXISTS (SELECT 1 FROM "UpdateItem" i WHERE i."updateId" = o."id")
ON CONFLICT ("userId", "date") DO NOTHING;

-- Move the "yesterday" lines there (after any that day already has). Oldest first, so that on consecutive days
-- a line is moved only once.
DO $$
DECLARE o RECORD;
BEGIN
  FOR o IN SELECT * FROM "_old_standups" ORDER BY "date" ASC LOOP
    UPDATE "UpdateItem" SET "updateId" = p."id", "position" = "UpdateItem"."position" + 100
    FROM "DailyUpdate" p
    WHERE "UpdateItem"."updateId" = o."id" AND p."userId" = o."userId" AND p."date" = o."date" - 1;
    -- The "today" text becomes the day's work, in lines of at most 200 characters.
    INSERT INTO "UpdateItem" ("id", "updateId", "title", "status", "position")
    SELECT gen_random_uuid()::text, o."id", substr(o."plan", n * 200 + 1, 200), 'DONE', n
    FROM generate_series(0, (length(o."plan") - 1) / 200) AS n;
    UPDATE "DailyUpdate" SET "plan" = NULL WHERE "id" = o."id";
  END LOOP;
END $$;

DROP TABLE "_old_standups";
