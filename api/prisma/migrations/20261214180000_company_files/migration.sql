-- A permanent record of every file attached to a task or a standup. Removing the task, the item or the image
-- does not remove its row here, so the bytes are kept. Triggers write it, so no upload path can be missed.
CREATE TABLE "CompanyFile" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "taskId" TEXT,
    "taskTitle" TEXT,
    "role" TEXT,
    "personId" TEXT NOT NULL,
    "personName" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER,
    "storageKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyFile_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "CompanyFile_source_sourceId_idx" ON "CompanyFile"("source", "sourceId");

ALTER TABLE "StandupImage" ADD COLUMN "size" INTEGER;
UPDATE "StandupImage" SET "size" = octet_length("data") WHERE "data" IS NOT NULL;
ALTER TABLE "HrIssuedPdf" ADD COLUMN "size" INTEGER;
UPDATE "HrIssuedPdf" SET "size" = octet_length("pdf") WHERE "pdf" IS NOT NULL;

INSERT INTO "CompanyFile"
SELECT gen_random_uuid()::text, 'task', i."id", t."id", t."title", i."role"::text, u."id", u."name",
       COALESCE(i."fileName", 'file'), COALESCE(i."contentType", 'application/octet-stream'), i."size", f."storageKey", i."createdAt"
FROM "TaskFile" f
JOIN "TaskItem" i ON i."id" = f."itemId"
JOIN "Task" t ON t."id" = i."taskId"
JOIN "User" u ON u."id" = t."assigneeId";

INSERT INTO "CompanyFile"
SELECT gen_random_uuid()::text, 'standup', s."id", NULL, NULL, NULL, u."id", u."name",
       s."fileName", s."contentType", s."size", s."storageKey", s."createdAt"
FROM "StandupImage" s
JOIN "DailyUpdate" d ON d."id" = s."updateId"
JOIN "User" u ON u."id" = d."userId";

CREATE FUNCTION record_task_file() RETURNS trigger AS $$
BEGIN
  -- A file copied to the bucket later keeps its row.
  IF TG_OP = 'UPDATE' AND NEW."storageKey" IS NOT NULL THEN
    UPDATE "CompanyFile" SET "storageKey" = NEW."storageKey"
    WHERE "source" = 'task' AND "sourceId" = NEW."itemId" AND "storageKey" IS NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "CompanyFile" WHERE "source" = 'task' AND "sourceId" = NEW."itemId" AND "storageKey" IS NOT DISTINCT FROM NEW."storageKey") THEN
    INSERT INTO "CompanyFile"
    SELECT gen_random_uuid()::text, 'task', i."id", t."id", t."title", i."role"::text, u."id", u."name",
           COALESCE(i."fileName", 'file'), COALESCE(i."contentType", 'application/octet-stream'), i."size", NEW."storageKey",
           CASE WHEN TG_OP = 'INSERT' THEN i."createdAt" ELSE (now() AT TIME ZONE 'UTC') END
    FROM "TaskItem" i
    JOIN "Task" t ON t."id" = i."taskId"
    JOIN "User" u ON u."id" = t."assigneeId"
    WHERE i."id" = NEW."itemId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "TaskFile_record" AFTER INSERT OR UPDATE ON "TaskFile" FOR EACH ROW EXECUTE FUNCTION record_task_file();

CREATE FUNCTION record_standup_image() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."storageKey" IS NOT NULL THEN
    UPDATE "CompanyFile" SET "storageKey" = NEW."storageKey"
    WHERE "source" = 'standup' AND "sourceId" = NEW."id" AND "storageKey" IS NULL;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM "CompanyFile" WHERE "source" = 'standup' AND "sourceId" = NEW."id" AND "storageKey" IS NOT DISTINCT FROM NEW."storageKey") THEN
    INSERT INTO "CompanyFile"
    SELECT gen_random_uuid()::text, 'standup', NEW."id", NULL, NULL, NULL, u."id", u."name",
           NEW."fileName", NEW."contentType", NEW."size", NEW."storageKey", NEW."createdAt"
    FROM "DailyUpdate" d
    JOIN "User" u ON u."id" = d."userId"
    WHERE d."id" = NEW."updateId";
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "StandupImage_record" AFTER INSERT OR UPDATE ON "StandupImage" FOR EACH ROW EXECUTE FUNCTION record_standup_image();
