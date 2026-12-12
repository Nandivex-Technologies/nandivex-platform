-- CreateTable
CREATE TABLE "StandupImage" (
    "id" TEXT NOT NULL,
    "updateId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StandupImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StandupImage_updateId_createdAt_idx" ON "StandupImage"("updateId", "createdAt");

-- AddForeignKey
ALTER TABLE "StandupImage" ADD CONSTRAINT "StandupImage_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "DailyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
