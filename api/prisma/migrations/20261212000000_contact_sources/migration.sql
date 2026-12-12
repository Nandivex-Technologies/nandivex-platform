ALTER TABLE "ContactMessage" ADD COLUMN "source" TEXT;

CREATE TABLE "ContactSource" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContactSource_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContactSource_label_key" ON "ContactSource"("label");

INSERT INTO "ContactSource" ("id", "label", "position") VALUES
  (gen_random_uuid()::text, 'Google search', 1),
  (gen_random_uuid()::text, 'LinkedIn', 2),
  (gen_random_uuid()::text, 'Instagram', 3),
  (gen_random_uuid()::text, 'WhatsApp or a friend', 4),
  (gen_random_uuid()::text, 'Existing customer', 5),
  (gen_random_uuid()::text, 'Other', 6);
