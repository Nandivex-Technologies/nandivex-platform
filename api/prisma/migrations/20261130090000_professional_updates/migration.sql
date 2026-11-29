-- Daily updates become a structured work report: items with project, status and time, plus manager review.
CREATE TYPE "UpdateItemStatus" AS ENUM ('DONE', 'IN_PROGRESS', 'BLOCKED');

CREATE TABLE "UpdateItem" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "project" TEXT,
    "title" TEXT NOT NULL,
    "status" "UpdateItemStatus" NOT NULL DEFAULT 'DONE',
    "minutes" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "UpdateItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UpdateItem_updateId_idx" ON "UpdateItem"("updateId");
ALTER TABLE "UpdateItem" ADD CONSTRAINT "UpdateItem_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "DailyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep what people already wrote: the old free-text "done" becomes one finished item.
INSERT INTO "UpdateItem" ("id", "updateId", "title", "status", "minutes", "position")
SELECT gen_random_uuid()::text, "id", "done", 'DONE', 0, 0 FROM "DailyUpdate" WHERE btrim("done") <> '';

ALTER TABLE "DailyUpdate" DROP COLUMN "done",
    ADD COLUMN "reviewedById" TEXT,
    ADD COLUMN "reviewedAt" TIMESTAMP(3),
    ADD COLUMN "reviewNote" TEXT;

ALTER TABLE "DailyUpdate" ADD CONSTRAINT "DailyUpdate_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Updates that were only pictures have nothing left to show; remove them.
DELETE FROM "DailyUpdate" WHERE "id" NOT IN (SELECT "updateId" FROM "UpdateItem");

-- Reactions, comments and pictures are gone from the feature.
DROP TABLE "UpdateReaction";
DROP TABLE "UpdateComment";
DROP TABLE "UpdateImage";
