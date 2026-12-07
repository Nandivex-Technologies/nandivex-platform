-- CreateTable
CREATE TABLE "IssueArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssueArea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IssueArea_name_key" ON "IssueArea"("name");

-- Starting areas. "Other" is always offered and is not stored.
INSERT INTO "IssueArea" ("id", "name") VALUES
  (gen_random_uuid(), 'Nandi'),
  (gen_random_uuid(), 'Vasuki'),
  (gen_random_uuid(), 'NandiRank'),
  (gen_random_uuid(), 'Portal'),
  (gen_random_uuid(), 'Website');
