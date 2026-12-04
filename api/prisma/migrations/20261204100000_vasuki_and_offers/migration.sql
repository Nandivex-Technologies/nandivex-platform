-- Orders say which app they are for; every earlier one is Nandi's.
ALTER TABLE "NandiOrder" ADD COLUMN "product" TEXT NOT NULL DEFAULT 'nandi';

-- A lower price with a last day.
ALTER TABLE "NandiSettings" ADD COLUMN "offerPricePaise" INTEGER, ADD COLUMN "offerEndsAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "NandiOrder_product_status_idx" ON "NandiOrder"("product", "status");
