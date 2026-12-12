-- AlterTable: meetings that already exist stay published.
ALTER TABLE "Meeting" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'approved',
ADD COLUMN "reviewNote" TEXT;
