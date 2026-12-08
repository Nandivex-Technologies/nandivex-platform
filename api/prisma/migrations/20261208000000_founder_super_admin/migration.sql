-- The company's own admin account is the Super Admin (role "Founder").
INSERT INTO "Role" ("id", "name", "nameKey") VALUES (gen_random_uuid(), 'Founder', 'founder') ON CONFLICT ("nameKey") DO NOTHING;
UPDATE "User" SET "role" = 'Founder' WHERE lower("email") = 'support@nandivex.com';
