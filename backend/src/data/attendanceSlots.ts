import { PoolClient } from "pg";

// Attendance states that occupy a slot, i.e. are reflected in sessions.player_count.
// A player joins as 'interested' (count +1), lockSession moves them to 'payment_pending',
// and confirmPlayer moves them to 'confirmed' - all three still hold their slot.
export const SLOT_HOLDING_STATES: readonly string[] = ["interested", "payment_pending", "confirmed"];

type LockedSession = { player_count: number; capacity: number; state: string };

/**
 * Call after a slot-holding player has been removed, inside the caller's transaction and
 * with the session row already locked (SELECT ... FOR UPDATE).
 *
 * If the session was full, the earliest waitlister takes over the freed slot and player_count
 * stays the same. Otherwise (or if nobody is waiting) player_count goes down by one.
 */
export async function releaseSlot(client: PoolClient, sessionId: string, session: LockedSession) {
    if (session.player_count >= session.capacity) {
        const { rows } = await client.query(
            `SELECT id FROM attendances WHERE session_id = $1 AND state = 'waitlist' ORDER BY joined_at ASC LIMIT 1 FOR UPDATE`,
            [sessionId]
        );

        if (rows.length > 0) {
            // A player promoted into a locked session owes payment straight away.
            const promotedState = session.state === "locked" ? "payment_pending" : "interested";
            await client.query(`UPDATE attendances SET state = $1 WHERE id = $2`, [promotedState, rows[0].id]);
            return;
        }
    }

    await client.query(`UPDATE sessions SET player_count = player_count - 1 WHERE id = $1`, [sessionId]);
}

/**
 * Call after anything that can remove the last unpaid player from a locked session: a payment
 * being confirmed, or a payment_pending player leaving. Must run inside the caller's transaction
 * with the session row already locked (SELECT ... FOR UPDATE).
 *
 * Moves a locked session to 'completed' once nobody owes payment. It requires at least one
 * confirmed player: a locked session everyone has left stays locked so the admin can unlock it,
 * rather than becoming an empty completed session that can never reopen.
 */
export async function completeIfAllPaid(client: PoolClient, sessionId: string) {
    const { rows } = await client.query(
        `SELECT COUNT(*) FILTER (WHERE state = 'payment_pending') AS pending,
                COUNT(*) FILTER (WHERE state = 'confirmed') AS confirmed
         FROM attendances WHERE session_id = $1`,
        [sessionId]
    );

    if (Number(rows[0].pending) === 0 && Number(rows[0].confirmed) > 0) {
        await client.query(`UPDATE sessions SET state = 'completed' WHERE id = $1 AND state = 'locked'`, [sessionId]);
    }
}
