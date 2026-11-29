-- CreateEnum
CREATE TYPE "StorageScope" AS ENUM ('PERSONAL', 'SHARED');

-- CreateTable
CREATE TABLE "StorageFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "scope" "StorageScope" NOT NULL,
    "ownerId" TEXT,
    "parentId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorageFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorageFile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "scope" "StorageScope" NOT NULL,
    "ownerId" TEXT,
    "folderId" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorageFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StorageFolder_scope_ownerId_parentId_idx" ON "StorageFolder"("scope", "ownerId", "parentId");
CREATE UNIQUE INDEX "StorageFile_storageKey_key" ON "StorageFile"("storageKey");
CREATE INDEX "StorageFile_scope_ownerId_folderId_idx" ON "StorageFile"("scope", "ownerId", "folderId");

-- AddForeignKey
ALTER TABLE "StorageFolder" ADD CONSTRAINT "StorageFolder_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StorageFolder" ADD CONSTRAINT "StorageFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "StorageFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StorageFile" ADD CONSTRAINT "StorageFile_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StorageFile" ADD CONSTRAINT "StorageFile_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "StorageFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
