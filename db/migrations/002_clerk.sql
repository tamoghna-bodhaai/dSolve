-- Clerk becomes the identity provider (expand step).
--
-- Each users row links to one Clerk user. Rows are created on a student's
-- first authenticated request (lib/auth.ts ensureUser) or by the Clerk
-- webhook, whichever comes first; an existing row with the same verified email
-- is linked rather than duplicated.
--
-- The old code/session columns and tables stay for now so the previous
-- release keeps working during the deploy overlap and on rollback. They are
-- dropped in a later contract migration once Clerk has been live without a
-- rollback (see db/migrations/README.md).

ALTER TABLE users ADD COLUMN clerk_id text UNIQUE;
ALTER TABLE users ALTER COLUMN code_hash DROP NOT NULL;
