-- An accepted idea stays open until a developer has built it.
ALTER TYPE "SuggestionStatus" ADD VALUE 'IMPLEMENTED';

ALTER TABLE "Suggestion" ADD COLUMN "implementedById" TEXT,
ADD COLUMN "implementedByName" TEXT,
ADD COLUMN "implementedAt" TIMESTAMP(3);

-- Pictures are deleted when an issue is closed or an idea is rejected or built. Clear any left from before.
DELETE FROM "IssueImage" WHERE "issueId" IN (SELECT "id" FROM "Issue" WHERE "status" = 'CLOSED');
DELETE FROM "SuggestionImage" WHERE "suggestionId" IN (SELECT "id" FROM "Suggestion" WHERE "status" = 'REJECTED');
