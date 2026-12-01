-- The subscription table of the first draft is replaced by one-time orders.
DROP TABLE "NandiSubscription";

-- CreateTable
CREATE TABLE "NandiOrder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "razorpayOrderId" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "validDays" INTEGER NOT NULL,
    "renewCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'created',
    "paymentId" TEXT,
    "code" TEXT,
    "validUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NandiOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NandiSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "pricePaise" INTEGER NOT NULL DEFAULT 19900,
    "validDays" INTEGER NOT NULL DEFAULT 30,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NandiSettings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NandiOrder_razorpayOrderId_key" ON "NandiOrder"("razorpayOrderId");

-- CreateIndex
CREATE INDEX "NandiOrder_email_idx" ON "NandiOrder"("email");
