import { Player, PlayerPosition, WaitList } from "../utility/types";
import  { pool } from "../setup/data";
import { DatabaseError } from "pg";
import ErrorParse from '../errorHandling/DataBaseErrorParser';
import { BadRequestError, ConflictError, InvalidParametersError, NotFoundError } from "../errorHandling/error";
import { SLOT_HOLDING_STATES, releaseSlot } from "./attendanceSlots";

// Session states in which players may still join or leave.
const JOINABLE_STATES: readonly string[] = ["unlocked", "locked"];

export async function getPlayerRepository(session_id: string) {
    try {
        const data = await pool.query(`SELECT id, name, state, primary_position, secondary_position, assigned_position FROM attendances where session_id = $1 AND (state = $2 OR state = $3 OR state = $4)`, [session_id, "interested", "confirmed", "payment_pending"]);

        let players: Player[] = data.rows.map((player) => {
            return {
                id: player.id,
                name: player.name,
                state: player.state,
                primary_position: player.primary_position,
                secondary_position: player.secondary_position,
                assigned_position: player.assigned_position
            }
        });

        return players;

    } catch (err) {
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err
    }
}

export async function getWaitlistRepository(session_id: string) {
    try {
        const data = await pool.query(`SELECT id, name, state, primary_position, secondary_position, assigned_position FROM attendances where session_id = $1 AND state = $2`, [session_id, "waitlist"]);

        let waitlist: WaitList[] = data.rows.map((player) => {
            return {
                id: player.id,
                name: player.name,
                state: player.state,
                primary_position: player.primary_position,
                secondary_position: player.secondary_position,
                assigned_position: player.assigned_position
            }
        });

        return waitlist;
    } catch (err) {
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err
    }
}

export async function createPlayerRepository(session_id: string, name: string, email: string, joined_at: string, user_token_hash: string, player_id: string) {
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');

        let attendance_state: string;

        const { rows: currentSession } = await client.query('SELECT state FROM sessions WHERE id = $1 FOR UPDATE', [session_id]);

        if (currentSession.length === 0) throw new NotFoundError();
        // Joining is only possible before the session is finalised: unlocked or locked.
        // completed / teams / cancelled sessions are closed.
        if (!JOINABLE_STATES.includes(currentSession[0].state)) throw new BadRequestError("Session is not open to new players", "WRONG STATE");

        // Take a free slot if there is one, in either joinable state, so there is never a free slot
        // while someone waits. A player taking a slot in a locked session owes the price fixed at
        // lock time straight away, the same as a waitlister promoted by releaseSlot.
        const { rowCount } = await client.query(`UPDATE sessions SET player_count = player_count + 1 WHERE id = $1 AND player_count < capacity`, [session_id]);

        if (rowCount !== 1) attendance_state = "waitlist";
        else attendance_state = currentSession[0].state === "locked" ? "payment_pending" : "interested";
            
        await client.query(`INSERT INTO attendances (id, name, email, user_token_hash, state, session_id, joined_at) VALUES ($1, $2, $3, $4, $5, $6, $7)`, [player_id, name, email, user_token_hash, attendance_state, session_id, joined_at]);
        await client.query('COMMIT');

        return attendance_state;
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}

export async function deletePlayerRepository(encryptedToken: string, sessionId: string) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // Lock the session row so player_count / waitlist promotion can't race another join or leave.
        const { rows: session } = await client.query(`SELECT player_count, capacity, state FROM sessions WHERE id = $1 FOR UPDATE`, [sessionId]);

        if (session.length === 0) throw new NotFoundError();

        if (!JOINABLE_STATES.includes(session[0].state)) throw new BadRequestError("Players can no longer leave this session", "WRONG STATE");

        // Scope the lookup to this session: a token only identifies a player within the session in the URL.
        const { rows: player } = await client.query(
            `SELECT id, state FROM attendances WHERE user_token_hash = $1 AND session_id = $2 FOR UPDATE`,
            [encryptedToken, sessionId]
        );

        if (player.length === 0) throw new InvalidParametersError();
        if (player[0].state === "confirmed") throw new BadRequestError("A player who has paid cannot leave the session", "ALREADY PAID");

        await client.query(`DELETE FROM attendances WHERE id = $1`, [player[0].id]);

        // Only a player who held a slot frees one; a waitlister leaving changes nothing else.
        if (SLOT_HOLDING_STATES.includes(player[0].state)) {
            // The session stays locked even if everyone left has paid: completing it is the host's
            // decision (finaliseSession), so a replacement can still join the freed slot.
            await releaseSlot(client, sessionId, session[0]);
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

export async function getIdFromTokenRepository(encryptedToken: String) {
    try {
        const { rows } = await pool.query(`SELECT id FROM attendances WHERE user_token_hash = $1`, [encryptedToken]);

        return rows[0]?.id;
    } catch (err) {
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err
    }
}

export async function setPositionsRepository(
    encryptedToken: string,
    sessionId: string,
    primaryPosition: PlayerPosition,
    secondaryPosition: PlayerPosition
) {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        const { rows } = await client.query(
            `SELECT a.id, s.state AS session_state
             FROM attendances a
             JOIN sessions s ON s.id = a.session_id
             WHERE s.id = $1 AND a.user_token_hash = $2
             FOR UPDATE OF a, s`,
            [sessionId, encryptedToken]
        );

        if (rows.length === 0) throw new NotFoundError();

        if (rows[0].session_state === 'teams') {
            throw new BadRequestError(
                'Position preferences are frozen once the session has moved to teams',
                'SESSION_IN_TEAMS_STATE'
            );
        }

        await client.query(
            `UPDATE attendances SET primary_position = $1, secondary_position = $2 WHERE id = $3`,
            [primaryPosition, secondaryPosition, rows[0].id]
        );

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        if (err instanceof DatabaseError) ErrorParse(err);
        else throw err;
    } finally {
        client.release();
    }
}