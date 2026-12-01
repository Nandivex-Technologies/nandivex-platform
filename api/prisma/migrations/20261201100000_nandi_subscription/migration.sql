-- CreateTable
CREATE TABLE "NandiSubscription" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "razorpaySubscriptionId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'created',
    "code" TEXT,
    "validUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NandiSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NandiSubscription_razorpaySubscriptionId_key" ON "NandiSubscription"("razorpaySubscriptionId");

-- CreateIndex
CREATE INDEX "NandiSubscription_email_idx" ON "NandiSubscription"("email");
