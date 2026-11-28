import { createSessionData, getSessionData } from '../data/sessionRepository';
import { Links, SessionBusinessRequest, SessionResult } from '../utility/types'
import { generateSHA256 } from '../utility/helper';

// Base URL of the frontend, used to build share links. Set per environment (compose, Railway).
const FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';

export async function createSessionBusiness(capacity: number, date: string, startTime: string, endTime: string, price: number, email: string, name: string, courtName: string, hostIsPlayer: boolean): Promise<Links> {
    // So I need to generate session ID with code - and generate my two links.
    const created_at = new Date().toISOString();
    const time_start = new Date(`${date}T${startTime}`).toISOString();
    const time_end = new Date(`${date}T${endTime}`).toISOString();
    
    const session_id = crypto.randomUUID();
    const opaque_token = crypto.randomUUID();
    // GENERATE USER LINK FOR SESSION.
    const user_link = `${FRONTEND_URL}/session/${session_id}`;
    // GENERATE ADMIN LINK FOR SESSION. 
    const admin_link = `${FRONTEND_URL}/session/${session_id}/${opaque_token}`;
    const admin_token_hash = generateSHA256(opaque_token);

    const cost_cents = Math.round((Number(price) * 100)); 

    const session_data: SessionBusinessRequest = {
        id: session_id,
        host_name: name,
        host_email: email,
        created_at,
        admin_token_hash,
        time_start,
        time_end,
        cost_cents,
        capacity,
        date,
        court_name: courtName,
        player_count: hostIsPlayer ? 1 : 0,
    }

    await createSessionData(session_data);

    return {
        host_link: admin_link,
        join_link: user_link,
        session_id,
    }
}

export async function getSessionBusiness(sessionId: string): Promise<SessionResult> {
    return await getSessionData(sessionId);
}