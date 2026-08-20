Description: While a session is in `teams` state, the admin sets one specific player's actual playing position (`middle`/`oppo`/`outside`/`lib`), independent of the player's own stated preference from FEAT-002 (the player's preference remains visible to the admin as a hint/reference, but the admin's assignment is authoritative and can differ from it). Reject with a state error if the session is not in `teams` state. This call ONLY sets position — deliberately split from team assignment (see FEAT-005).

The player does not need to already be assigned to a team — position may be set independent of, or before, team placement (see FEAT-005). Multiple players on the same team may be assigned the same position; the API does not enforce uniqueness — managing valid lineups is the admin's responsibility. Calling this endpoint again for a player who already has a position simply overwrites it (no swap logic against other players' assignments). Passing `position: null` unsets/clears the player's position. Assigning a position has no side effects — it does not change session state, readiness, or any other player. Concurrent writes for the same player follow last-write-wins (currently low-risk since sessions have a single admin).

Input:  {
    position: 'middle'|'oppo'|'outside'|'lib'|null
}

Errors:
- State error if the session is not in `teams` state (as above).
- 400 if `:playerId` does not exist / is not part of the session.
- Admin authorization (`:adminId` validity) is handled by existing middleware, not by this handler.
- All error responses use the API's existing shared error format.

Output: NO OUTPUT. res.status(200).json({success: true});
Route: PATCH /api/admin/:sessionId/:adminId/:playerId/assignPosition
