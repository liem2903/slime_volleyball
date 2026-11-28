import { pool } from "../setup/data";
import { BadRequestError, InvalidParametersError, NotFoundError } from "../errorHandling/error"
import { DatabaseError } from "pg";
import ErrorParse from '../errorHandling/DataBaseErrorParser';
import { TeamPosition } from "../utility/types";
import { SLOT_HOLDING_STATES, releaseSlot } from "./attendanceSlots";

export async function lockSessionRepository(state: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state, cost_cents, player_count FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state === state) throw new BadRequestError("Session is already in the suggested changed state", "REDUNDANT CHANGE");
        // This endpoint only performs unlocked -> locked. Every other transition has its own
        // endpoint (unlockSession, finaliseSession, moveToTeams) with its own rules.
        if (state !== "locked") throw new BadRequestError("lockSession can only move a session to 'locked'", "INVALID TRANSITION");
        if (session_data[0].state !== "unlocked") throw new BadRequestError("Only an unlocked session can be locked", "WRONG STATE");
        if (session_data[0].player_count < 2) throw new BadRequestError("Not enough players to lock", "NOT ENOUGH PLAYERS");

        // Price is split across every slot-holder, host included (player_count starts at 1 for a playing host).
        const price = Math.ceil(Number(session_data[0].cost_cents) / Number(session_data[0].player_count));

        await client.query('UPDATE sessions SET state = $1, price_per_player = $2 WHERE id = $3', ["locked", price, sessionId]);
        await client.query('UPDATE attendances SET state = $1 WHERE session_id = $2 AND state = $3', ["payment_pending", sessionId, "interested"]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');

        if (err instanceof DatabaseError) ErrorParse(err)
        else throw err;
    } finally {
        client.release();
    }
}

export async function kickPlayerRepository(playerId: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        const { rows: session_data } = await client.query('SELECT player_count, capacity, state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new InvalidParametersError();

        // Scope the lookup to this session: an admin may only kick players from their own session.
        const { rows: player } = await client.query('SELECT state FROM attendances WHERE id = $1 AND session_id = $2 FOR UPDATE', [playerId, sessionId]);

        if (player.length === 0) throw new InvalidParametersError();
        if (session_data[0].state != "unlocked") throw new BadRequestError("Session state is not unlocked", "WRONG STATE");

        await client.query('DELETE FROM attendances WHERE id = $1', [playerId]);

        // Only a player who held a slot frees one; kicking a waitlister changes nothing else.
        if (SLOT_HOLDING_STATES.includes(player[0].state)) {
            await releaseSlot(client, sessionId, session_data[0]);
        }

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err)
        else throw err;
    } finally {
        client.release();
    }
}


export async function swapStatesRepository(waitlistId: string, interestedId: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new InvalidParametersError();

        // Both players must belong to this session: an admin may only swap players in their own session.
        const { rows: waitlistedPlayer } = await client.query(`SELECT state FROM attendances WHERE id = $1 AND session_id = $2 FOR UPDATE`, [waitlistId, sessionId]);
        const { rows: interestedPlayer } = await client.query(`SELECT state FROM attendances WHERE id = $1 AND session_id = $2 FOR UPDATE`, [interestedId, sessionId]);

        if (waitlistedPlayer.length === 0 || interestedPlayer.length === 0 || waitlistedPlayer[0].state != "waitlist" || interestedPlayer[0].state != "interested") throw new InvalidParametersError();

        if (session_data[0].state != "unlocked") throw new BadRequestError("Locked state can not swap players", "Wrong State");

        await client.query('UPDATE attendances SET state = $1 WHERE id = $2', ["interested", waitlistId]);
        await client.query('UPDATE attendances SET state = $1 WHERE id = $2', ["waitlist", interestedId]);

        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK");

        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function confirmPlayerRepository(playerId: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: sessionData } = await client.query('SELECT state, id FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (sessionData.length == 0) throw new InvalidParametersError();
        if (sessionData[0].state != "locked") throw new BadRequestError("Player is not in locked session", "State Error");

        const { rows: playerData } = await client.query('SELECT state FROM attendances WHERE id = $1 AND session_id = $2', [playerId, sessionId]);

        if (playerData.length == 0) throw new NotFoundError();
        if (playerData[0].state != "payment_pending") throw new BadRequestError("Player is not in locked session", "State Error");

        // Confirming the last payment does not complete the session: the host finalises it
        // explicitly (finaliseSessionRepository), so a slot freed later can still be filled.
        await client.query('UPDATE attendances SET state = $1 WHERE id = $2', ["confirmed", playerId]);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');

        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function changeCapacityRepository(capacity: number, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT capacity, player_count, state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data[0].state != "unlocked") throw new BadRequestError("Session state is not unlocked", "WRONG STATE");

        let player_count = session_data[0].player_count;

        if (capacity > player_count) {
            const room = capacity - player_count;

            const { rows: promoted } = await client.query(
                `UPDATE attendances SET state = 'interested'
                 WHERE id IN (
                    SELECT id FROM attendances WHERE session_id = $1 AND state = 'waitlist' ORDER BY joined_at ASC LIMIT $2
                 )
                 RETURNING id`,
                [sessionId, room]
            );

            player_count += promoted.length;
        } else if (capacity < player_count) {
            const excess = player_count - capacity;

            const { rows: demoted } = await client.query(
                `UPDATE attendances SET state = 'waitlist'
                 WHERE id IN (
                    SELECT id FROM attendances WHERE session_id = $1 AND state = 'interested' ORDER BY joined_at DESC LIMIT $2
                 )
                 RETURNING id`,
                [sessionId, excess]
            );

            player_count -= demoted.length;
        }

        await client.query('UPDATE sessions SET capacity = $1, player_count = $2 WHERE id = $3', [capacity, player_count, sessionId]);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');

        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function moveToTeamsRepository(teams: {id: string, name: string, color: string | null, capacity: number}[], sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state != "completed") throw new BadRequestError("Session state is not completed", "WRONG STATE");

        await client.query('UPDATE sessions SET state = $1 WHERE id = $2', ["teams", sessionId]);

        for (const team of teams) {
            await client.query(
                'INSERT INTO teams (id, session_id, name, color, capacity) VALUES ($1, $2, $3, $4, $5)',
                [team.id, sessionId, team.name, team.color, team.capacity]
            );
        }

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function assignTeamRepository(playerId: string, teamId: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state != "teams") throw new BadRequestError("Session state is not teams", "WRONG STATE");

        const { rows: player_data } = await client.query('SELECT state, team_id FROM attendances WHERE id = $1 AND session_id = $2 FOR UPDATE', [playerId, sessionId]);

        if (player_data.length === 0) throw new BadRequestError("Player not found in this session", "INVALID PLAYER");
        if (player_data[0].state != "confirmed") throw new BadRequestError("Player is not confirmed", "INVALID PLAYER STATE");

        const currentTeamId = player_data[0].team_id;

        const { rows: team_data } = await client.query('SELECT capacity FROM teams WHERE id = $1 AND session_id = $2 FOR UPDATE', [teamId, sessionId]);

        if (team_data.length === 0) throw new BadRequestError("Team not found in this session", "INVALID TEAM");

        if (currentTeamId !== teamId) {
            const { rows: occupancy } = await client.query('SELECT COUNT(*)::int AS count FROM attendances WHERE team_id = $1', [teamId]);

            if (occupancy[0].count >= team_data[0].capacity) throw new BadRequestError("Team is at capacity", "TEAM FULL");

            await client.query('UPDATE attendances SET team_id = $1, assigned_position = NULL WHERE id = $2', [teamId, playerId]);
        }

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function assignPositionRepository(playerId: string, position: TeamPosition | null, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state != "teams") throw new BadRequestError("Session state is not teams", "WRONG STATE");

        const { rows: player_data } = await client.query('SELECT state FROM attendances WHERE id = $1 AND session_id = $2 FOR UPDATE', [playerId, sessionId]);

        if (player_data.length === 0) throw new BadRequestError("Player not found in this session", "INVALID PLAYER");
        if (player_data[0].state != "confirmed") throw new BadRequestError("Player is not confirmed", "INVALID PLAYER STATE");

        await client.query('UPDATE attendances SET assigned_position = $1 WHERE id = $2', [position, playerId]);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function unlockSessionRepository(sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state, capacity, player_count FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state !== "locked") throw new BadRequestError("Only a locked session can be unlocked", "WRONG STATE");

        const { rows: confirmedPlayers } = await client.query(`SELECT id FROM attendances WHERE session_id = $1 AND state = $2`, [sessionId, "confirmed"]);

        if (confirmedPlayers.length > 0) throw new BadRequestError("Cannot unlock a session with confirmed payments", "PAYMENT ALREADY CONFIRMED");

        // Undo the lock: everyone the lock asked to pay goes back to plain 'interested'.
        await client.query('UPDATE attendances SET state = $1 WHERE session_id = $2 AND state = $3', ["interested", sessionId, "payment_pending"]);

        // Joins take free slots in either state, so this is normally a no-op. It is kept as a
        // safeguard: an unlocked session with free slots and a waitlist is inconsistent, so fill
        // the room oldest-first, the same way changeCapacity does.
        const room = session_data[0].capacity - session_data[0].player_count;
        let player_count = session_data[0].player_count;

        if (room > 0) {
            const { rows: promoted } = await client.query(
                `UPDATE attendances SET state = 'interested'
                 WHERE id IN (
                    SELECT id FROM attendances WHERE session_id = $1 AND state = 'waitlist' ORDER BY joined_at ASC LIMIT $2
                 )
                 RETURNING id`,
                [sessionId, room]
            );
            player_count += promoted.length;
        }

        await client.query('UPDATE sessions SET state = $1, price_per_player = NULL, player_count = $2 WHERE id = $3', ["unlocked", player_count, sessionId]);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');

        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

/**
 * locked -> completed, on the host's explicit request. Completion used to happen automatically
 * on the last payment or the last unpaid player leaving, which closed the session with a free
 * slot the host could no longer fill. Now the host decides when nobody else can join.
 *
 * Requires nobody still owing payment, and at least one confirmed player so an empty locked
 * session is unlocked rather than completed (a completed session can never reopen).
 */
export async function finaliseSessionRepository(sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows: session_data } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [sessionId]);

        if (session_data.length === 0) throw new NotFoundError();
        if (session_data[0].state !== "locked") throw new BadRequestError("Only a locked session can be finalised", "WRONG STATE");

        const { rows } = await client.query(
            `SELECT COUNT(*) FILTER (WHERE state = 'payment_pending') AS pending,
                    COUNT(*) FILTER (WHERE state = 'confirmed') AS confirmed
             FROM attendances WHERE session_id = $1`,
            [sessionId]
        );

        if (Number(rows[0].pending) > 0) throw new BadRequestError("Some players have not paid yet", "PAYMENT PENDING");
        if (Number(rows[0].confirmed) === 0) throw new BadRequestError("No players have paid: unlock the session instead", "NO CONFIRMED PLAYERS");

        await client.query(`UPDATE sessions SET state = 'completed' WHERE id = $1`, [sessionId]);
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');

        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}
