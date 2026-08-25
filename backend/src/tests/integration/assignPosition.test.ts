import { expect, test, describe, beforeEach, afterEach } from "@jest/globals";
import request from "supertest";

import { app } from "../../setup/app";
import { SessionRequest, TeamPosition } from "../../utility/types";
import {
    addAdminSession,
    addPaymentPendingPlayer,
    setSessionState,
    setPlayerState,
    setPlayerTeamId,
    setPlayerAssignedPosition,
    getPlayerAssignedPosition,
    getPlayerTeamId,
    getPlayerPositions,
    getTeams,
    getSessionState,
    deleteTeams,
    deletePlayer,
    deleteSession,
    setupSessionInTeamsState,
    moveSessionToTeams,
    addConfirmedPlayer,
} from "./helpers/session.testHelper";

// FEAT-006: PATCH /api/admin/:sessionId/:adminId/:playerId/assignPosition, body { position: 'middle'|'oppo'|'outside'|'lib'|'setter'|null }.
// Written against FEAT/[FEAT-006].md ahead of the implementation (TDD) - expected to fail/404
// until the route/controller/business/repository layers exist.
//
// Design decisions filling gaps the spec text leaves open, confirmed with the spec owner:
//   - A player whose state isn't 'confirmed' is rejected 400 - FEAT-006's text doesn't restate
//     this requirement (it's silent), but the spec owner confirmed it applies here the same way
//     it does on the sibling assignTeam endpoint.
//   - adminId mismatch and a non-existent sessionId both resolve to 401 (UnauthorisedRequest) via
//     the shared check_is_admin middleware, matching every other admin route - there's no
//     403/404 class for either case anywhere in this codebase.
//   - An unknown/wrong-session playerId is 400 (BadRequestError), matching the WRONG-STATE-style
//     pattern used throughout adminRepository.ts, not 404.
//   - Sessions only move forward out of `teams` (never back), so a state check racing a state
//     transition mid-request isn't a reachable path worth testing here.

const mockSession: SessionRequest = {
    host_name: "Liem Phan",
    time_start: "10:26:00",
    time_end: "11:36:00",
    cost_cents: 200,
    capacity: 20,
    court_name: "Olympic Park",
    date: "2026-07-10",
    host_email: "liemphan802@gmail.com",
    host_is_player: true,
};

const POSITIONS: readonly TeamPosition[] = ["middle", "oppo", "outside", "lib", "setter"];
const NON_CONFIRMED_STATES = ["waitlist", "interested", "payment_pending", "cancelled", "payment_cancelled"] as const;
const NON_TEAMS_STATES = ["unlocked", "locked", "completed", "cancelled"] as const;

function assignPosition(sessionId: String, adminHash: string, playerId: String, position: TeamPosition | null) {
    return request(app).patch(`/api/admin/${sessionId}/${adminHash}/${playerId}/assignPosition`).send({ position });
}

describe("assignPosition - happy path", () => {
    let id: String, hash: string, teams: Awaited<ReturnType<typeof getTeams>>, playerId: String;

    beforeEach(async () => {
        ({ id, hash, teams } = await setupSessionInTeamsState(mockSession, [10, 10]));
        ({ id: playerId } = await addConfirmedPlayer(id, `assignposition-hp-${crypto.randomUUID()}@gmail.com`));
    });

    afterEach(async () => {
        await deletePlayer(playerId, id);
        await deleteTeams(id);
        await deleteSession(id);
    });

    test.each(POSITIONS)("sets an unset position to '%s'", async (position) => {
        const res = await assignPosition(id, hash, playerId, position);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ success: true });
        expect(await getPlayerAssignedPosition(playerId)).toBe(position);
    });

    test("overwrites an existing position with a different value", async () => {
        await setPlayerAssignedPosition(playerId, "middle");

        const res = await assignPosition(id, hash, playerId, "lib");

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBe("lib");
    });

    test("re-issuing the currently-stored value succeeds", async () => {
        await setPlayerAssignedPosition(playerId, "outside");

        const res = await assignPosition(id, hash, playerId, "outside");

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBe("outside");
    });

    test("clears a position with position: null", async () => {
        await setPlayerAssignedPosition(playerId, "oppo");

        const res = await assignPosition(id, hash, playerId, null);

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBeNull();
    });

    test("succeeds for a player who has no team yet", async () => {
        expect(await getPlayerTeamId(playerId)).toBeNull();

        const res = await assignPosition(id, hash, playerId, "middle");

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBe("middle");
    });

    test("does not change session state or another player's assigned position", async () => {
        const { id: otherPlayerId } = await addConfirmedPlayer(id, `assignposition-hp-sideeffect-${crypto.randomUUID()}@gmail.com`);
        await setPlayerAssignedPosition(otherPlayerId, "outside");

        try {
            const res = await assignPosition(id, hash, playerId, "middle");

            expect(res.status).toBe(200);
            expect(await getSessionState(id)).toBe("teams");
            expect(await getPlayerAssignedPosition(otherPlayerId)).toBe("outside");
        } finally {
            await deletePlayer(otherPlayerId, id);
        }
    });

    test("two players on the same team may be assigned the same position", async () => {
        const { id: otherPlayerId } = await addConfirmedPlayer(id, `assignposition-hp-dup-${crypto.randomUUID()}@gmail.com`);
        await setPlayerTeamId(playerId, teams[0].id);
        await setPlayerTeamId(otherPlayerId, teams[0].id);

        try {
            const [resA, resB] = await Promise.all([
                assignPosition(id, hash, playerId, "middle"),
                assignPosition(id, hash, otherPlayerId, "middle"),
            ]);

            expect(resA.status).toBe(200);
            expect(resB.status).toBe(200);
            expect(await getPlayerAssignedPosition(playerId)).toBe("middle");
            expect(await getPlayerAssignedPosition(otherPlayerId)).toBe("middle");
        } finally {
            await deletePlayer(otherPlayerId, id);
        }
    });
});

describe("assignPosition - interaction with a player's own preference (FEAT-002)", () => {
    test("admin's assignment is authoritative and leaves the player's own stated preference untouched", async () => {
        const { id, hash: adminHash } = await addAdminSession(mockSession);
        const { id: playerId, hash: playerHash } = await addConfirmedPlayer(
            id,
            `assignposition-pref-${crypto.randomUUID()}@gmail.com`,
        );

        try {
            // Preferences are only settable before the session reaches 'teams' (FEAT-002),
            // so this has to be recorded before moving the session into that state.
            const prefRes = await request(app)
                .patch(`/api/players/positions/${id}/${playerHash}`)
                .send({ primary_position: "middle", secondary_position: "oppo" });
            expect(prefRes.status).toBe(200);

            await setSessionState(id, "completed");
            await moveSessionToTeams(id, adminHash, [10, 10]);

            const res = await assignPosition(id, adminHash, playerId, "lib");

            expect(res.status).toBe(200);
            expect(await getPlayerAssignedPosition(playerId)).toBe("lib");
            expect(await getPlayerPositions(playerId)).toEqual({ primary_position: "middle", secondary_position: "oppo" });
        } finally {
            await deletePlayer(playerId, id);
            await deleteTeams(id);
            await deleteSession(id);
        }
    });
});

describe("assignPosition - edge cases", () => {
    let id: String, hash: string, playerId: String;

    beforeEach(async () => {
        ({ id, hash } = await setupSessionInTeamsState(mockSession, [10, 10]));
        ({ id: playerId } = await addConfirmedPlayer(id, `assignposition-edge-${crypto.randomUUID()}@gmail.com`));
    });

    afterEach(async () => {
        await deletePlayer(playerId, id);
        await deleteTeams(id);
        await deleteSession(id);
    });

    test("clearing an already-unset position is a no-op success", async () => {
        expect(await getPlayerAssignedPosition(playerId)).toBeNull();

        const res = await assignPosition(id, hash, playerId, null);

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBeNull();
    });

    test("back-to-back calls always leave the last write in place", async () => {
        for (const position of ["middle", "oppo", "outside", "lib", "setter", null] as const) {
            const res = await assignPosition(id, hash, playerId, position);
            expect(res.status).toBe(200);
        }

        expect(await getPlayerAssignedPosition(playerId)).toBeNull();
    });

    test("concurrent writes for the same player both succeed, last-write-wins", async () => {
        const responses = await Promise.all([
            assignPosition(id, hash, playerId, "middle"),
            assignPosition(id, hash, playerId, "oppo"),
        ]);

        expect(responses.map((r) => r.status)).toEqual([200, 200]);
        expect(["middle", "oppo"]).toContain(await getPlayerAssignedPosition(playerId));
    });
});

describe("assignPosition - cross-feature interaction with assignTeam (FEAT-005)", () => {
    test("reassigning a player's team afterward resets the position this endpoint just set", async () => {
        const { id, hash, teams } = await setupSessionInTeamsState(mockSession, [10, 10]);
        const { id: playerId } = await addConfirmedPlayer(id, `assignposition-crossfeat-${crypto.randomUUID()}@gmail.com`);

        try {
            const posRes = await assignPosition(id, hash, playerId, "middle");
            expect(posRes.status).toBe(200);

            const teamRes = await request(app).patch(`/api/admin/${id}/${hash}/${playerId}/assignTeam`).send({ team_id: teams[0].id });
            expect(teamRes.status).toBe(200);

            expect(await getPlayerAssignedPosition(playerId)).toBeNull();
        } finally {
            await deletePlayer(playerId, id);
            await deleteTeams(id);
            await deleteSession(id);
        }
    });
});

describe("assignPosition - session state errors", () => {
    test.each(NON_TEAMS_STATES)("rejects when session state is '%s', not 'teams'", async (state) => {
        const { id, hash } = await addAdminSession(mockSession);
        const { id: playerId } = await addConfirmedPlayer(id, `assignposition-sessstate-${state}@gmail.com`);
        await setSessionState(id, state);

        try {
            const res = await assignPosition(id, hash, playerId, "middle");

            expect(res.status).toBe(400);
            expect(await getPlayerAssignedPosition(playerId)).toBeNull();
        } finally {
            await deletePlayer(playerId, id);
            await deleteSession(id);
        }
    });
});

describe("assignPosition - player & status validation", () => {
    test("rejects a playerId that does not exist", async () => {
        const { id, hash } = await setupSessionInTeamsState(mockSession, [10, 10]);

        try {
            const res = await assignPosition(id, hash, crypto.randomUUID(), "middle");
            expect(res.status).toBe(400);
        } finally {
            await deleteTeams(id);
            await deleteSession(id);
        }
    });

    test("rejects a playerId that exists but belongs to a different session", async () => {
        const { id, hash } = await setupSessionInTeamsState(mockSession, [10, 10]);
        const { id: otherId } = await addAdminSession(mockSession);
        const { id: foreignPlayerId } = await addConfirmedPlayer(otherId, "assignposition-foreign-player@gmail.com");

        try {
            const res = await assignPosition(id, hash, foreignPlayerId, "middle");

            expect(res.status).toBe(400);
            expect(await getPlayerAssignedPosition(foreignPlayerId)).toBeNull();
        } finally {
            await deletePlayer(foreignPlayerId, otherId);
            await deleteSession(otherId);
            await deleteTeams(id);
            await deleteSession(id);
        }
    });

    test.each(NON_CONFIRMED_STATES)("rejects a player whose state is '%s', not 'confirmed'", async (state) => {
        const { id, hash } = await setupSessionInTeamsState(mockSession, [10, 10]);
        const { id: playerId } = await addPaymentPendingPlayer(id, crypto.randomUUID(), `assignposition-status-${state}@gmail.com`);
        await setPlayerState(playerId, state);

        try {
            const res = await assignPosition(id, hash, playerId, "middle");

            expect(res.status).toBe(400);
            expect(await getPlayerAssignedPosition(playerId)).toBeNull();
        } finally {
            await deletePlayer(playerId, id);
            await deleteTeams(id);
            await deleteSession(id);
        }
    });
});

describe("assignPosition - admin authorization", () => {
    test("rejects when adminId does not match the session's actual admin", async () => {
        const { id, teams } = await setupSessionInTeamsState(mockSession, [10, 10]);
        const { id: playerId } = await addConfirmedPlayer(id, "assignposition-badadmin@gmail.com");

        try {
            const res = await assignPosition(id, "FAKE_ID", playerId, "middle");

            expect(res.status).toBe(401);
            expect(await getPlayerAssignedPosition(playerId)).toBeNull();
        } finally {
            await deletePlayer(playerId, id);
            await deleteTeams(id);
            await deleteSession(id);
        }
    });

    test("rejects when the session does not exist", async () => {
        const res = await assignPosition(crypto.randomUUID(), "FAKE_ID", crypto.randomUUID(), "middle");
        expect(res.status).toBe(401);
    });
});

describe("assignPosition - request validation", () => {
    let id: String, hash: string, playerId: String;

    beforeEach(async () => {
        ({ id, hash } = await setupSessionInTeamsState(mockSession, [10, 10]));
        ({ id: playerId } = await addConfirmedPlayer(id, `assignposition-reqval-${crypto.randomUUID()}@gmail.com`));
    });

    afterEach(async () => {
        await deletePlayer(playerId, id);
        await deleteTeams(id);
        await deleteSession(id);
    });

    test("rejects a missing position field in the request body", async () => {
        const res = await request(app).patch(`/api/admin/${id}/${hash}/${playerId}/assignPosition`).send({});

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    test("rejects a position value outside the enum", async () => {
        const res = await request(app).patch(`/api/admin/${id}/${hash}/${playerId}/assignPosition`).send({ position: "setterr" });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    test("rejects a non-string, non-null position value", async () => {
        const res = await request(app).patch(`/api/admin/${id}/${hash}/${playerId}/assignPosition`).send({ position: 123 });

        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty("errors");
    });

    test("ignores unexpected extra fields in the request body", async () => {
        const res = await request(app)
            .patch(`/api/admin/${id}/${hash}/${playerId}/assignPosition`)
            .send({ position: "middle", team_id: "not-a-real-team" });

        expect(res.status).toBe(200);
        expect(await getPlayerAssignedPosition(playerId)).toBe("middle");
        expect(await getPlayerTeamId(playerId)).toBeNull();
    });
});
