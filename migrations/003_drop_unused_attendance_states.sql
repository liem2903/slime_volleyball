-- 'cancelled' and 'payment_cancelled' were never written by the app. Postgres cannot drop enum
-- values, so recreate attendance_state without them. The column cast fails (and the transaction
-- rolls back) if any row still holds a removed value, rather than silently rewriting it.
BEGIN;

ALTER TYPE attendance_state RENAME TO attendance_state_old;

CREATE TYPE attendance_state AS ENUM ('waitlist', 'confirmed', 'payment_pending', 'interested');

ALTER TABLE attendances ALTER COLUMN state DROP DEFAULT;
ALTER TABLE attendances
    ALTER COLUMN state TYPE attendance_state
    USING state::text::attendance_state;
ALTER TABLE attendances ALTER COLUMN state SET DEFAULT 'interested';

DROP TYPE attendance_state_old;

COMMIT;
