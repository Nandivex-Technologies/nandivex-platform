-- AlterTable
ALTER TABLE "User" ADD COLUMN "canAssignTasks" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TaskEdit" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "editedById" TEXT,
    "editedByName" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskEdit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TaskEdit_taskId_createdAt_idx" ON "TaskEdit"("taskId", "createdAt");

-- AddForeignKey
ALTER TABLE "TaskEdit" ADD CONSTRAINT "TaskEdit_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskEdit" ADD CONSTRAINT "TaskEdit_editedById_fkey" FOREIGN KEY ("editedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
