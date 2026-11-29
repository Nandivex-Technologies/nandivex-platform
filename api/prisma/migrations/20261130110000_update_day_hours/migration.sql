-- Hours are one total per day instead of per work item.
ALTER TABLE "DailyUpdate" ADD COLUMN "minutes" INTEGER NOT NULL DEFAULT 0;
UPDATE "DailyUpdate" d SET "minutes" = LEAST(1440, COALESCE((SELECT SUM(i."minutes") FROM "UpdateItem" i WHERE i."updateId" = d."id"), 0));
ALTER TABLE "UpdateItem" DROP COLUMN "minutes";
