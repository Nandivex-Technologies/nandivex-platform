-- CreateTable
CREATE TABLE "SuggestionImage" (
    "id" TEXT NOT NULL,
    "suggestionId" TEXT NOT NULL,
    "uploaderId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SuggestionImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SuggestionImage_suggestionId_createdAt_idx" ON "SuggestionImage"("suggestionId", "createdAt");

-- AddForeignKey
ALTER TABLE "SuggestionImage" ADD CONSTRAINT "SuggestionImage_suggestionId_fkey" FOREIGN KEY ("suggestionId") REFERENCES "Suggestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;
