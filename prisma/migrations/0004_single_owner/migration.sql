-- Fail if a database already contains conflicting administrators. Never demote a user silently.
CREATE UNIQUE INDEX "one_paani_owner" ON "Member" ("role") WHERE "role"='admin';
