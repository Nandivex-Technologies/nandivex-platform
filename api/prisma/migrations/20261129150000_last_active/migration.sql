ALTER TABLE "User" ADD COLUMN "lastActiveAt" TIMESTAMP(3);
UPDATE "User" SET "lastActiveAt" = "lastLoginAt" WHERE "lastLoginAt" IS NOT NULL;
