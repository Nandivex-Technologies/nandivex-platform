-- Short, human-friendly employee number (shown as NVX-0001). Existing users are numbered by join date.
CREATE SEQUENCE "User_employeeNo_seq";
ALTER TABLE "User" ADD COLUMN "employeeNo" INTEGER;
UPDATE "User" u SET "employeeNo" = n.rn FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY "createdAt", id) AS rn FROM "User") n WHERE u.id = n.id;
SELECT setval('"User_employeeNo_seq"', COALESCE((SELECT MAX("employeeNo") FROM "User"), 0) + 1, false);
ALTER TABLE "User" ALTER COLUMN "employeeNo" SET DEFAULT nextval('"User_employeeNo_seq"');
ALTER TABLE "User" ALTER COLUMN "employeeNo" SET NOT NULL;
ALTER SEQUENCE "User_employeeNo_seq" OWNED BY "User"."employeeNo";
CREATE UNIQUE INDEX "User_employeeNo_key" ON "User"("employeeNo");
