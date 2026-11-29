ALTER TABLE "StorageFile" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "StorageFile_uploadedById_idx" ON "StorageFile"("uploadedById");
