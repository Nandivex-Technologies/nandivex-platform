-- When people may post their daily update (India time). One row, id 1.
CREATE TABLE "UpdateSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "windowEnabled" BOOLEAN NOT NULL DEFAULT true,
    "opensAt" TEXT NOT NULL DEFAULT '17:00',
    "closesAt" TEXT NOT NULL DEFAULT '23:00',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UpdateSettings_pkey" PRIMARY KEY ("id")
);

INSERT INTO "UpdateSettings" ("id", "updatedAt") VALUES (1, CURRENT_TIMESTAMP);
