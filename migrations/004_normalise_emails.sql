-- Emails are now lowercased and trimmed by the API before they are stored, so the
-- UNIQUE (email, session_id) constraint treats "Bob@x.com" and "bob@x.com" as the same player.
-- Bring existing rows in line, then let the database enforce it.
-- If two rows in one session differ only by case/whitespace, the UPDATE violates the unique
-- constraint and the whole transaction rolls back: resolve those duplicates by hand first.
BEGIN;

UPDATE attendances SET email = lower(btrim(email)) WHERE email <> lower(btrim(email));
UPDATE sessions SET host_email = lower(btrim(host_email)) WHERE host_email <> lower(btrim(host_email));

ALTER TABLE attendances ADD CONSTRAINT attendances_email_normalised CHECK (email = lower(btrim(email)));
ALTER TABLE sessions ADD CONSTRAINT sessions_host_email_normalised CHECK (host_email = lower(btrim(host_email)));

COMMIT;
