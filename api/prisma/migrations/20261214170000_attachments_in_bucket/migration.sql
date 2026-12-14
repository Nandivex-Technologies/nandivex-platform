-- Attachment bytes move to the private bucket. Existing rows keep theirs until scripts/move-files-to-s3 copies them.
ALTER TABLE "ProfilePhoto" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "TaskFile" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "TaskMaterialUpload" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "StandupImage" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "IssueImage" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "data" DROP NOT NULL;
ALTER TABLE "HrIssuedPdf" ADD COLUMN "storageKey" TEXT, ALTER COLUMN "pdf" DROP NOT NULL;
