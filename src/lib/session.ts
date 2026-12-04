import { getIronSession } from "iron-session";
import { getRequestContext, type CookieWriteOptions } from "./request-context";
import { defaultSession, getSessionOptions, type SessionData } from "./session-options";

export { defaultSession, getSessionOptions, type SessionData };

export async function getSession() {
    const ctx = getRequestContext();

    function setCookie(name: string, value: string, cookie?: CookieWriteOptions): void;
    function setCookie(options: { name: string; value: string } & CookieWriteOptions): void;
    function setCookie(
        nameOrOptions: string | ({ name: string; value: string } & CookieWriteOptions),
        value?: string,
        cookie?: CookieWriteOptions,
    ): void {
        if (typeof nameOrOptions === "string") {
            ctx.setCookie(nameOrOptions, value ?? "", cookie);
            return;
        }
        const { name, value: cookieValue, ...options } = nameOrOptions;
        ctx.setCookie(name, cookieValue, options);
    }

    const cookieStore = {
        get: (name: string) => {
            const value = ctx.getCookie(name);
            return value !== undefined ? { name, value } : undefined;
        },
        set: setCookie,
    };

    const session = await getIronSession<SessionData>(cookieStore, getSessionOptions());

    if (!session.isLoggedIn) {
        session.isLoggedIn = defaultSession.isLoggedIn;
    }

    return session;
}
