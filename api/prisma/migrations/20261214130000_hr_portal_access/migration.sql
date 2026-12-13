BEGIN;

ALTER TABLE "User"
  ADD COLUMN "deactivatedAt" TIMESTAMP(3),
  ADD COLUMN "sessionVersion" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "inviteRequired" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "inviteTokenHash" TEXT,
  ADD COLUMN "inviteExpiresAt" TIMESTAMP(3),
  ADD COLUMN "joiningDate" DATE,
  ADD COLUMN "designation" TEXT,
  ADD COLUMN "reportingContact" TEXT;

CREATE UNIQUE INDEX "User_inviteTokenHash_key" ON "User"("inviteTokenHash");

CREATE TABLE "HrIssuedPdf" (
  "documentId" TEXT NOT NULL PRIMARY KEY,
  "pdf" BYTEA NOT NULL,
  CONSTRAINT "HrIssuedPdf_documentId_fkey"
    FOREIGN KEY ("documentId") REFERENCES "HrDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

COMMIT;
