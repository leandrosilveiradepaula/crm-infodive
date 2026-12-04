import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { defaultSession, getSessionOptions, type SessionData } from "./session-options";

export { defaultSession, getSessionOptions, type SessionData };

export async function getSession() {
    const cookieStore = await cookies();
    const session = await getIronSession<SessionData>(cookieStore, getSessionOptions());

    if (!session.isLoggedIn) {
        session.isLoggedIn = defaultSession.isLoggedIn;
    }

    return session;
}
