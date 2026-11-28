import { Router, Request, Response } from 'express';
import { lockSession, kickPlayer, swapStates, confirmPlayer, unlockSession, changeCapacity, moveToTeams, assignTeam, assignPosition, finaliseSession } from '../controllers/adminController';

import { validate } from '../middleware/sessionMiddleware'
import { ChangeStateSchema } from '../schemas/changeSessionState';
import { ChangeCapacitySchema } from '../schemas/changeCapacity';
import { MoveToTeamsSchema } from '../schemas/moveToTeams';
import { AssignTeamSchema } from '../schemas/assignTeam';
import { AssignPositionSchema } from '../schemas/assignPosition';

const router = Router({mergeParams: true});

router.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

router.patch('/lockSession', validate(ChangeStateSchema), lockSession);
router.delete('/:playerId/deletePlayer', kickPlayer);
router.patch('/:waitlistId/:interestedId/swapStates', swapStates);
router.patch('/:playerId/confirm', confirmPlayer);
router.patch('/unlockSession', unlockSession);
router.patch('/finaliseSession', finaliseSession);
router.patch('/changeCapacity', validate(ChangeCapacitySchema), changeCapacity);
router.patch('/moveToTeams', validate(MoveToTeamsSchema), moveToTeams);
router.patch('/:playerId/assignTeam', validate(AssignTeamSchema), assignTeam);
router.patch('/:playerId/assignPosition', validate(AssignPositionSchema), assignPosition);

export default router;
