-- The team has no fixed hours yet, so reports can be posted any time until a manager turns the window on.
ALTER TABLE "UpdateSettings" ALTER COLUMN "windowEnabled" SET DEFAULT false;
UPDATE "UpdateSettings" SET "windowEnabled" = false;
