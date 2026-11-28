CREATE TABLE "DailyUpdate" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "done" TEXT NOT NULL,
    "plan" TEXT,
    "blockers" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DailyUpdate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DailyUpdate_userId_date_key" ON "DailyUpdate"("userId", "date");
CREATE INDEX "DailyUpdate_date_idx" ON "DailyUpdate"("date");

ALTER TABLE "DailyUpdate" ADD CONSTRAINT "DailyUpdate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "UpdateImage" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UpdateImage_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UpdateImage_updateId_idx" ON "UpdateImage"("updateId");

ALTER TABLE "UpdateImage" ADD CONSTRAINT "UpdateImage_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "DailyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "UpdateReaction" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UpdateReaction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UpdateReaction_updateId_userId_emoji_key" ON "UpdateReaction"("updateId", "userId", "emoji");

ALTER TABLE "UpdateReaction" ADD CONSTRAINT "UpdateReaction_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "DailyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UpdateReaction" ADD CONSTRAINT "UpdateReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "UpdateComment" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UpdateComment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "UpdateComment_updateId_createdAt_idx" ON "UpdateComment"("updateId", "createdAt");

ALTER TABLE "UpdateComment" ADD CONSTRAINT "UpdateComment_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "DailyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "UpdateComment" ADD CONSTRAINT "UpdateComment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
