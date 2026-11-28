ALTER TABLE "Task"
  ADD COLUMN "scheduledAt" TIMESTAMP(3),
  ADD COLUMN "scheduleReady" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "assignedAt" TIMESTAMP(3);

CREATE INDEX "Task_scheduleReady_scheduledAt_idx" ON "Task"("scheduleReady", "scheduledAt");
