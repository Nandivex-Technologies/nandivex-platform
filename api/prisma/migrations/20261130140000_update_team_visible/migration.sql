-- Whether employees can see each other's daily reports (managers always can).
ALTER TABLE "UpdateSettings" ADD COLUMN "teamVisible" BOOLEAN NOT NULL DEFAULT false;
