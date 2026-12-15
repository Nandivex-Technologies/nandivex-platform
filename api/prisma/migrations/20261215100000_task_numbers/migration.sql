-- A running number for every task (TASK-0001), never reused. Existing tasks are numbered oldest first.
CREATE SEQUENCE "Task_number_seq";

ALTER TABLE "Task" ADD COLUMN "number" INTEGER;

UPDATE "Task" t
SET "number" = n.rn
FROM (SELECT "id", ROW_NUMBER() OVER (ORDER BY "createdAt" ASC, "id" ASC) AS rn FROM "Task") n
WHERE t."id" = n."id";

SELECT setval('"Task_number_seq"', COALESCE((SELECT MAX("number") FROM "Task"), 0) + 1, false);

ALTER TABLE "Task" ALTER COLUMN "number" SET DEFAULT nextval('"Task_number_seq"');
ALTER TABLE "Task" ALTER COLUMN "number" SET NOT NULL;
ALTER SEQUENCE "Task_number_seq" OWNED BY "Task"."number";

CREATE UNIQUE INDEX "Task_number_key" ON "Task"("number");
