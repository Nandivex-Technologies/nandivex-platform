CREATE TABLE "HrRoleResponsibilities" (
  "roleKey" TEXT NOT NULL PRIMARY KEY,
  "roleName" TEXT NOT NULL,
  "responsibilities" TEXT NOT NULL,
  "updatedById" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
