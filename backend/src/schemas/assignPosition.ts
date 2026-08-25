import { z } from "zod";

const TeamPositionEnum = z.enum(['middle', 'oppo', 'outside', 'lib', 'setter']);

export const AssignPositionSchema = z.object({
    position: TeamPositionEnum.nullable(),
});
