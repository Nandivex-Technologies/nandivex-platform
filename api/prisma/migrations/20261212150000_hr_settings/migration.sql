-- CreateTable
CREATE TABLE "HrSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "terms" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HrSettings_pkey" PRIMARY KEY ("id")
);
