import { z } from "zod";

export const PlayerSchema = z.object({
    name: z.string().min(1),
    // Normalise before validating so "Bob@x.com " and "bob@x.com" are the same person: the
    // UNIQUE (email, session_id) constraint compares exact strings.
    email: z.string().trim().toLowerCase().pipe(z.email()),
    session_id: z.string().min(1),
});