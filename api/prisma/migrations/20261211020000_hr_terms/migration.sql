-- The terms a person agreed to when accepting a letter.
ALTER TABLE "HrDocument" ADD COLUMN "termsText" TEXT,
ADD COLUMN "termsAgreedAt" TIMESTAMP(3);
