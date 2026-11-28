ALTER TABLE "TaskItem" ADD COLUMN "description" TEXT;

CREATE TABLE "TaskMaterialUpload" (
  "id" TEXT NOT NULL,
  "taskId" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "size" INTEGER NOT NULL,
  "data" BYTEA NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TaskMaterialUpload_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaskMaterialUpload_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "TaskMaterialUpload_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "TaskMaterialUpload_taskId_ownerId_idx" ON "TaskMaterialUpload"("taskId", "ownerId");
CREATE INDEX "TaskMaterialUpload_expiresAt_idx" ON "TaskMaterialUpload"("expiresAt");
