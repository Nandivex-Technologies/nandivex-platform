-- CreateTable
CREATE TABLE "HrDocument" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "kind" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fields" JSONB NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "tokenHash" TEXT,
    "respondBy" DATE,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "viewedAt" TIMESTAMP(3),
    "respondedAt" TIMESTAMP(3),
    "responseName" TEXT,
    "declineReason" TEXT,

    CONSTRAINT "HrDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HrDocument_number_key" ON "HrDocument"("number");

-- CreateIndex
CREATE UNIQUE INDEX "HrDocument_tokenHash_key" ON "HrDocument"("tokenHash");

-- CreateIndex
CREATE INDEX "HrDocument_userId_idx" ON "HrDocument"("userId");

-- CreateIndex
CREATE INDEX "HrDocument_email_idx" ON "HrDocument"("email");
