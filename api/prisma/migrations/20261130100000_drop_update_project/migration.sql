-- Work items no longer carry a free-text project.
ALTER TABLE "UpdateItem" DROP COLUMN "project";
