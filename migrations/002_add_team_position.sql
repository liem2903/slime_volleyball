-- The admin-assigned lineup position (FEAT-006) is a superset of a player's own stated preference
-- (FEAT-002): 'setter' is a lineup role, not a preference option. Give assigned_position its own
-- enum so primary/secondary_position stay restricted to player_position at the DB level.
BEGIN;

CREATE TYPE team_position AS ENUM ('middle', 'oppo', 'outside', 'lib', 'setter');

ALTER TABLE attendances
    ALTER COLUMN assigned_position TYPE team_position
    USING assigned_position::text::team_position;

COMMIT;
