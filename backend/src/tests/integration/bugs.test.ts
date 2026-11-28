// Regression tests for the critical/high bugs found in review.
// Every test asserts the CORRECT behaviour, so each one fails against the current code
// and should pass once the corresponding bug is fixed.
import { expect, test, describe, afterEach, jest } from "@jest/globals";
import request from "supertest";
import { app } from "../../setup/app";
import { pool } from "../../setup/data";
import { SessionRequest } from "../../utility/types";
import {
    addAdminSession,
    addInterestedPlayer,
    addWaitlistedPlayer,
    addConfirmedPlayer,
    addPaymentPendingPlayer,
    doesPlayerExist,
    getPlayerState,
    getSessionState,
    getSessionPlayerCount,
    setSessionState,
    setupSessionInTeamsState,
    getPlayerAssignedPosition,
    getPlayerTeamId,
} from "./helpers/session.testHelper";

const baseSession: SessionRequest = {
    host_name: "Host",
    time_start: "10:00:00",
    time_end: "11:00:00",
    cost_cents: 2000,
    capacity: 20,
    court_name: "Court",
    date: "2026-07-10",
    host_email: "host@example.com",
    host_is_player: true,
};
const fullAtThree: SessionRequest = { ...baseSession, capacity: 3 };

// Track every session a test creates so afterEach can remove it (children first: attendances -> teams -> sessions).
const created: String[] = [];
async function newAdminSession(req: SessionRequest = baseSession) {
    const s = await addAdminSession(req);
    created.push(s.id);
    return s;
}
afterEach(async () => {
    jest.restoreAllMocks();
    for (const id of created.splice(0)) {
        await pool.query("DELETE FROM attendances WHERE session_id = $1", [id]);
        await pool.query("DELETE FROM teams WHERE session_id = $1", [id]);
        await pool.query("DELETE FROM sessions WHERE id = $1", [id]);
    }
});

async function setJoinedAt(playerId: string, iso: string) {
    await pool.query("UPDATE attendances SET joined_at = $1 WHERE id = $2", [iso, playerId]);
}

// Builds a session at capacity 3 (host + 2 interested) with two waitlisted players, W1 joined before W2.
async function fullSessionWithTwoWaitlisted() {
    const { id, hash } = await newAdminSession(fullAtThree);
    await addInterestedPlayer(id, crypto.randomUUID(), "p1@example.com");
    await addInterestedPlayer(id, crypto.randomUUID(), "p2@example.com");
    const w1 = await addWaitlistedPlayer(id, crypto.randomUUID(), "w1@example.com");
    const w2 = await addWaitlistedPlayer(id, crypto.randomUUID(), "w2@example.com");
    await setJoinedAt(w1.id as string, "2026-01-01T00:00:00Z");
    await setJoinedAt(w2.id as string, "2026-01-02T00:00:00Z");
    return { id, hash, w1, w2 };
}

describe("BUG 1 - player leave (DELETE /api/players/delete/:sessionId/:userToken)", () => {
    test("1a: an unknown token must not change player_count", async () => {
        const { id } = await newAdminSession();
        await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");
        const before = await getSessionPlayerCount(id);

        await request(app).delete(`/api/players/delete/${id}/not-a-real-token`);

        expect(await getSessionPlayerCount(id)).toBe(before);
    });

    test("1b: a waitlisted player leaving a full session must not promote another waitlister", async () => {
        const { id, w1, w2 } = await fullSessionWithTwoWaitlisted();

        await request(app).delete(`/api/players/delete/${id}/${w1.hash}`);

        // Nobody in the session left, so there is still no room: W2 must stay waitlisted.
        expect(await getPlayerState(w2.id)).toBe("waitlist");
    });

    test("1c: a waitlisted player leaving a non-full session must not decrement player_count", async () => {
        const { id } = await newAdminSession();
        await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");
        const w = await addWaitlistedPlayer(id, crypto.randomUUID(), "w@example.com");
        const before = await getSessionPlayerCount(id);

        await request(app).delete(`/api/players/delete/${id}/${w.hash}`);

        expect(await getSessionPlayerCount(id)).toBe(before);
    });

    test("1d: a token from session B used with session A's id must not delete the session-B player", async () => {
        const a = await newAdminSession();
        const b = await newAdminSession();
        const victim = await addInterestedPlayer(b.id, crypto.randomUUID(), "victim@example.com");

        await request(app).delete(`/api/players/delete/${a.id}/${victim.hash}`);

        expect(await doesPlayerExist(victim.id)).toBe(true);
    });
});

describe("BUG 2 - admin kick (DELETE /api/admin/:sessionId/:adminId/:playerId/deletePlayer)", () => {
    test("2a: admin of session A must not be able to kick a player from session B", async () => {
        const a = await newAdminSession();
        const b = await newAdminSession();
        const victim = await addInterestedPlayer(b.id, crypto.randomUUID(), "victim@example.com");

        const res = await request(app).delete(`/api/admin/${a.id}/${a.hash}/${victim.id}/deletePlayer`);

        expect(res.status).not.toBe(200);
        expect(await doesPlayerExist(victim.id)).toBe(true);
    });

    test("2b: kicking a waitlisted player from a full session must not promote another waitlister", async () => {
        const { id, hash, w1, w2 } = await fullSessionWithTwoWaitlisted();

        await request(app).delete(`/api/admin/${id}/${hash}/${w2.id}/deletePlayer`);

        expect(await getPlayerState(w1.id)).toBe("waitlist");
    });
});

describe("BUG 3 - swap (PATCH /api/admin/:sessionId/:adminId/:waitlistId/:interestedId/swapStates)", () => {
    test("3a: an unknown waitlist id returns 400, not a 500 crash", async () => {
        const { id, hash } = await newAdminSession();
        const p = await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");

        const res = await request(app).patch(`/api/admin/${id}/${hash}/${crypto.randomUUID()}/${p.id}/swapStates`);

        expect(res.status).toBe(400);
    });

    test("3b: admin of session A must not be able to swap a waitlisted player belonging to session B", async () => {
        const a = await newAdminSession();
        const b = await newAdminSession();
        const mine = await addInterestedPlayer(a.id, crypto.randomUUID(), "mine@example.com");
        const theirs = await addWaitlistedPlayer(b.id, crypto.randomUUID(), "theirs@example.com");

        const res = await request(app).patch(`/api/admin/${a.id}/${a.hash}/${theirs.id}/${mine.id}/swapStates`);

        expect(res.status).not.toBe(200);
        expect(await getPlayerState(theirs.id)).toBe("waitlist");
    });
});

describe("BUG 4 - lockSession accepts arbitrary target states", () => {
    test("4a: lockSession must not jump an unlocked session straight to 'completed'", async () => {
        const { id, hash } = await newAdminSession();
        await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");

        const res = await request(app).patch(`/api/admin/${id}/${hash}/lockSession`).send({ state: "completed" });

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe("unlocked");
    });

    test("4b: lockSession must not re-lock a session that is already in 'teams'", async () => {
        const { id, hash } = await newAdminSession();
        await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");
        await setSessionState(id, "teams");

        const res = await request(app).patch(`/api/admin/${id}/${hash}/lockSession`).send({ state: "locked" });

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe("teams");
    });
});

describe("BUG 5 - BEGIN/COMMIT are not awaited", () => {
    test("5: if COMMIT fails, createPlayer must report an error instead of 200", async () => {
        const { id } = await newAdminSession();

        // Hand out a real client whose COMMIT is turned into a ROLLBACK followed by a failure,
        // so nothing is persisted and the code under test sees a failed commit.
        const realConnect = pool.connect.bind(pool) as () => Promise<any>;
        jest.spyOn(pool, "connect").mockImplementationOnce((async () => {
            const client = await realConnect();
            const realQuery = client.query.bind(client);
            const realRelease = client.release.bind(client);
            client.query = (...args: any[]) =>
                args[0] === "COMMIT"
                    ? realQuery("ROLLBACK").then(() => { throw new Error("simulated COMMIT failure"); })
                    : realQuery(...args);
            client.release = (...args: any[]) => { client.query = realQuery; return realRelease(...args); };
            return client;
        }) as any);

        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on("unhandledRejection", onUnhandled);
        try {
            const res = await request(app)
                .post("/api/players/create")
                .send({ session_id: id, name: "P", email: "commit@example.com" });
            await new Promise((r) => setTimeout(r, 200)); // let any dangling rejection surface

            expect(res.status).not.toBe(200);
            expect(unhandled).toHaveLength(0);
        } finally {
            process.off("unhandledRejection", onUnhandled);
        }
    });
});

describe("BUG 6 - 'setter' passes validation but is not in the DB enum", () => {
    // Decision: 'setter' IS a valid lineup position (TeamPosition). Migration 002 gives
    // assigned_position its own team_position enum, so this must succeed instead of a 500.
    test("6: assigning 'setter' succeeds and is persisted", async () => {
        const { id, hash } = await setupSessionInTeamsState(baseSession, [6, 6]);
        created.push(id);
        const p = await addConfirmedPlayer(id, "p@example.com");

        const res = await request(app).patch(`/api/admin/${id}/${hash}/${p.id}/assignPosition`).send({ position: "setter" });

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(p.id)).toBe("setter");
    });
});

describe("BUG 7 - admin mismatch on assignTeam", () => {
    // Decision: every admin route rejects a wrong adminId with 401 via check_is_admin
    // (see admin.test.ts FEAT-005 notes), not the 403 the spec text literally says.
    test("7: assignTeam with the wrong adminId returns 401 and leaves the player unassigned", async () => {
        const { id, teams } = await setupSessionInTeamsState(baseSession, [6, 6]);
        created.push(id);
        const p = await addConfirmedPlayer(id, "p@example.com");

        const res = await request(app)
            .patch(`/api/admin/${id}/${crypto.randomUUID()}/${p.id}/assignTeam`)
            .send({ team_id: teams[0].id });

        expect(res.status).toBe(401);
        expect(await getPlayerTeamId(p.id)).toBeNull();
    });
});

describe("BUG 8 - unlockSession does not undo the lock", () => {
    test("8a: after lock -> unlock, payment_pending players go back to interested", async () => {
        const { id, hash } = await newAdminSession();
        const p = await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");

        expect((await request(app).patch(`/api/admin/${id}/${hash}/lockSession`).send({ state: "locked" })).status).toBe(200);
        expect((await request(app).patch(`/api/admin/${id}/${hash}/unlockSession`)).status).toBe(200);

        expect(await getPlayerState(p.id)).toBe("interested");
    });

    test("8b: a cancelled session cannot be unlocked", async () => {
        const { id, hash } = await newAdminSession();
        await setSessionState(id, "cancelled");

        const res = await request(app).patch(`/api/admin/${id}/${hash}/unlockSession`);

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe("cancelled");
    });
});

describe("BUG 9 - joining is allowed in any session state", () => {
    test.each(["completed", "teams", "cancelled"])("9: joining a '%s' session is rejected and player_count is unchanged", async (state) => {
        const { id } = await newAdminSession();
        await setSessionState(id, state);
        const before = await getSessionPlayerCount(id);

        const res = await request(app)
            .post("/api/players/create")
            .send({ session_id: id, name: "Late", email: `late-${state}@example.com` });

        expect(res.status).toBe(400);
        expect(await getSessionPlayerCount(id)).toBe(before);
    });
});

describe("BUG 10 - leaving is allowed after payment / in teams state", () => {
    test("10: a confirmed player in a 'teams' session cannot leave", async () => {
        const { id } = await setupSessionInTeamsState(baseSession, [6, 6]);
        created.push(id);
        const p = await addConfirmedPlayer(id, "paid@example.com");

        const res = await request(app).delete(`/api/players/delete/${id}/${p.hash}`);

        expect(res.status).toBe(400);
        expect(await doesPlayerExist(p.id)).toBe(true);
    });
});

describe("BUG 11 - unknown session ids crash with 500 instead of 404", () => {
    test("11a: joining an unknown session returns 404", async () => {
        const res = await request(app)
            .post("/api/players/create")
            .send({ session_id: crypto.randomUUID(), name: "P", email: "p@example.com" });

        expect(res.status).toBe(404);
    });

    test("11b: leaving an unknown session returns 404", async () => {
        const res = await request(app).delete(`/api/players/delete/${crypto.randomUUID()}/whatever`);

        expect(res.status).toBe(404);
    });
});

describe("BUG 12 - the host's slot in player_count", () => {
    // Decision: a playing host holds a slot (player_count starts at 1, and they share the cost)
    // but has no attendance row, so the players API returns player_count - 1 rows.
    test.each([
        [true, 1],
        [false, 0],
    ])("12: host_is_player=%s starts player_count at %i with no attendance rows", async (hostIsPlayer, expectedCount) => {
        const create = await request(app).post("/api/session/create").send({ ...baseSession, cost_cents: 20, host_is_player: hostIsPlayer });
        expect(create.status).toBe(200);
        const id = create.body.data.session_id;
        created.push(id);

        const players = await request(app).get(`/api/players/${id}`);

        expect(await getSessionPlayerCount(id)).toBe(expectedCount);
        expect(players.body.data).toHaveLength(0);
    });
});

describe("BUG 13 - check_is_admin swallows DB errors", () => {
    test("13: a DB failure in the admin check returns 500 instead of hanging", async () => {
        const { id, hash } = await newAdminSession();
        jest.spyOn(pool, "query").mockImplementationOnce((() => Promise.reject(new Error("simulated DB outage"))) as any);

        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => unhandled.push(reason);
        process.on("unhandledRejection", onUnhandled);
        try {
            const res: any = await request(app)
                .patch(`/api/admin/${id}/${hash}/unlockSession`)
                .timeout(2000)
                .catch((err) => err);

            expect(res.status).toBe(500);
        } finally {
            process.off("unhandledRejection", onUnhandled);
        }
    });
});

describe("Locked session stuck after the last unpaid player leaves", () => {
    async function lockedSessionWithOnePaidOnePending(req: SessionRequest = baseSession) {
        const { id } = await newAdminSession(req);
        const paid = await addConfirmedPlayer(id, "paid@example.com");
        const pending = await addPaymentPendingPlayer(id, crypto.randomUUID(), "pending@example.com");
        await setSessionState(id, "locked");
        return { id, paid, pending };
    }

    test("the last payment_pending player leaving keeps the session locked (host finalises it)", async () => {
        const { id, pending } = await lockedSessionWithOnePaidOnePending();

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await doesPlayerExist(pending.id)).toBe(false);
        expect(await getSessionState(id)).toBe("locked");
    });

    test("joining a locked session with a free slot is waitlisted, not given the slot", async () => {
        // capacity 3: host + paid + pending; the pending player leaving frees a slot.
        const { id, pending } = await lockedSessionWithOnePaidOnePending(fullAtThree);

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);
        const res = await request(app).post(`/api/players/create`).send({ name: "Friend", email: "friend@example.com", session_id: id });

        expect(res.status).toBe(200);
        expect(await getPlayerState(res.body.data.id)).toBe("waitlist");
        expect(await getSessionPlayerCount(id)).toBe(2);
        expect(await getSessionState(id)).toBe("locked");
    });

    test("a slot holder leaving a locked session that is not full promotes the top waitlister", async () => {
        // default capacity leaves free slots: host + paid + pending, then two waitlisters.
        const { id, pending } = await lockedSessionWithOnePaidOnePending();
        const first = await request(app).post(`/api/players/create`).send({ name: "First", email: "first@example.com", session_id: id });
        const second = await request(app).post(`/api/players/create`).send({ name: "Second", email: "second@example.com", session_id: id });
        const countBefore = await getSessionPlayerCount(id);

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await getPlayerState(first.body.data.id)).toBe("payment_pending");
        expect(await getPlayerState(second.body.data.id)).toBe("waitlist");
        expect(await getSessionPlayerCount(id)).toBe(countBefore);
    });

    test("a slot holder leaving a locked session with nobody waiting just frees the slot", async () => {
        const { id, pending } = await lockedSessionWithOnePaidOnePending();
        const countBefore = await getSessionPlayerCount(id);

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await getSessionPlayerCount(id)).toBe(countBefore - 1);
    });

    test("unlocking fills the free slots from the waitlist, oldest first", async () => {
        // capacity 4: host + one interested player leaves two free slots.
        const { id, hash } = await newAdminSession({ ...baseSession, capacity: 4 });
        await addInterestedPlayer(id, crypto.randomUUID(), "p@example.com");
        expect((await request(app).patch(`/api/admin/${id}/${hash}/lockSession`).send({ state: "locked" })).status).toBe(200);

        const joiners = [];
        for (const [i, email] of ["a@example.com", "b@example.com", "c@example.com"].entries()) {
            const res = await request(app).post(`/api/players/create`).send({ name: email, email, session_id: id });
            expect(await getPlayerState(res.body.data.id)).toBe("waitlist");
            await setJoinedAt(res.body.data.id, `2026-01-0${i + 1}T00:00:00Z`);
            joiners.push(res.body.data.id);
        }

        expect((await request(app).patch(`/api/admin/${id}/${hash}/unlockSession`)).status).toBe(200);

        expect(await getPlayerState(joiners[0])).toBe("interested");
        expect(await getPlayerState(joiners[1])).toBe("interested");
        expect(await getPlayerState(joiners[2])).toBe("waitlist");
        expect(await getSessionPlayerCount(id)).toBe(4);
    });

    test("joining a full locked session is waitlisted and leaves player_count unchanged", async () => {
        const { id } = await lockedSessionWithOnePaidOnePending(fullAtThree);

        const res = await request(app).post(`/api/players/create`).send({ name: "Late", email: "late@example.com", session_id: id });

        expect(res.status).toBe(200);
        expect(await getPlayerState(res.body.data.id)).toBe("waitlist");
        expect(await getSessionPlayerCount(id)).toBe(3);
    });

    test("a payment_pending player leaving while another still owes keeps it locked", async () => {
        const { id, pending } = await lockedSessionWithOnePaidOnePending();
        await addPaymentPendingPlayer(id, crypto.randomUUID(), "pending2@example.com");

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await getSessionState(id)).toBe("locked");
    });

    test("a full session promotes a waitlister to payment_pending and stays locked", async () => {
        // capacity 3: host + paid + pending, so the session is full.
        const { id, pending } = await lockedSessionWithOnePaidOnePending(fullAtThree);
        const w = await addWaitlistedPlayer(id, crypto.randomUUID(), "w@example.com");

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await getPlayerState(w.id)).toBe("payment_pending");
        expect(await getSessionState(id)).toBe("locked");
    });

    test("the last player leaving a locked session with no payments keeps it locked (still unlockable)", async () => {
        const { id } = await newAdminSession();
        const pending = await addPaymentPendingPlayer(id, crypto.randomUUID(), "pending@example.com");
        await setSessionState(id, "locked");

        await request(app).delete(`/api/players/delete/${id}/${pending.hash}`);

        expect(await getSessionState(id)).toBe("locked");
    });
});

describe("Host finalises a locked session", () => {
    const finalise = (id: String, hash: string) => request(app).patch(`/api/admin/${id}/${hash}/finaliseSession`);

    test("completes a locked session once everyone has paid", async () => {
        const { id, hash } = await newAdminSession();
        await addConfirmedPlayer(id, "paid@example.com");
        await setSessionState(id, "locked");

        const res = await finalise(id, hash);

        expect(res.status).toBe(200);
        expect(await getSessionState(id)).toBe("completed");
    });

    test("is refused while a player still owes payment", async () => {
        const { id, hash } = await newAdminSession();
        await addConfirmedPlayer(id, "paid@example.com");
        await addPaymentPendingPlayer(id, crypto.randomUUID(), "pending@example.com");
        await setSessionState(id, "locked");

        const res = await finalise(id, hash);

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe("locked");
    });

    test("is refused when nobody has paid (the host should unlock instead)", async () => {
        const { id, hash } = await newAdminSession();
        await setSessionState(id, "locked");

        const res = await finalise(id, hash);

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe("locked");
    });

    test.each(["unlocked", "completed", "teams", "cancelled"])("is refused from '%s'", async (state) => {
        const { id, hash } = await newAdminSession();
        await addConfirmedPlayer(id, "paid@example.com");
        await setSessionState(id, state);

        const res = await finalise(id, hash);

        expect(res.status).toBe(400);
        expect(await getSessionState(id)).toBe(state);
    });

    test("is refused with another session's admin token", async () => {
        const { id } = await newAdminSession();
        const other = await newAdminSession();
        await addConfirmedPlayer(id, "paid@example.com");
        await setSessionState(id, "locked");

        const res = await finalise(id, other.hash);

        expect(res.status).toBe(401);
        expect(await getSessionState(id)).toBe("locked");
    });
});
