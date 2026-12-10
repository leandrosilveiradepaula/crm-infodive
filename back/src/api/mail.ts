import { mailNoArgsSchema, type MailConnectionStatus } from '../contracts/mail';
import { MICROSOFT_CALLBACK_PATH } from '../contracts/auth';
import type { Actor } from '../db/actor';
import { parseMicrosoftAuthEnv } from '../lib/env';
import { logOperationalError } from '../lib/operational-telemetry';
import { requireRequestActor } from '../lib/request-actor';
import { getRequestContext, tryGetRequestContext } from '../lib/request-context';
import {
    createMailConnectionService,
    MAIL_INTENT_TTL_SECONDS,
    MailConnectionError,
    type MailConnectionService,
} from '../services/MailConnectionService';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

const INTENT_COOKIE = 'crm_mail_oauth';

export interface MailApiDependencies {
    requestActor?: () => Promise<Actor>;
    service?: MailConnectionService;
    env?: Record<string, string | undefined>;
}

const isSecureOrigin = (url: string) => url.startsWith('https://');

/** `POST /api/crm/mail`: the single place where the Outlook connection starts and ends. */
export function createMailApi(deps: MailApiDependencies = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createMailConnectionService();

    return createDomainRpcHandler('mail', {
        getConnection: declareRpcOperation({
            // Declared as a write so that every mail operation checks `Origin` (FR-33).
            kind: 'write', schema: mailNoArgsSchema,
            handler: async () => service.getStatus(await requestActor()),
        }),
        connect: declareRpcOperation({
            kind: 'write', schema: mailNoArgsSchema,
            handler: async () => {
                const { url, intent } = await service.startConnection(await requestActor());
                getRequestContext().setCookie(INTENT_COOKIE, intent, {
                    httpOnly: true,
                    secure: isSecureOrigin(parseMicrosoftAuthEnv(deps.env).BETTER_AUTH_URL),
                    sameSite: 'lax',
                    path: MICROSOFT_CALLBACK_PATH,
                    maxAge: MAIL_INTENT_TTL_SECONDS,
                });
                return { url };
            },
        }),
        disconnect: declareRpcOperation({
            kind: 'write', schema: mailNoArgsSchema,
            handler: async () => service.disconnect(await requestActor()),
        }),
    });
}

export const handleMailApi = createMailApi();

/** Return from the Microsoft consent screen. Always answers with a redirect inside the CRM. */
export function createMailOAuthCallback(deps: MailApiDependencies = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const service = deps.service ?? createMailConnectionService();

    return async function handleMailOAuthCallback(request: Request): Promise<Response> {
        const origin = parseMicrosoftAuthEnv(deps.env).BETTER_AUTH_URL;
        const redirect = (path: string) => new Response(null, {
            status: 302,
            headers: {
                Location: origin + path,
                'Cache-Control': 'private, no-store',
                'Set-Cookie': `${INTENT_COOKIE}=; Path=${MICROSOFT_CALLBACK_PATH}; Max-Age=0; HttpOnly; SameSite=Lax`
                    + (isSecureOrigin(origin) ? '; Secure' : ''),
            },
        });
        const params = new URL(request.url).searchParams;

        let actor: Actor;
        try {
            actor = await requestActor();
        } catch {
            return redirect('/login');
        }
        try {
            await service.completeConnection(actor, {
                intent: tryGetRequestContext()?.getCookie(INTENT_COOKIE),
                state: params.get('state') ?? '',
                code: params.get('code') ?? undefined,
                error: params.get('error') ?? undefined,
            });
        } catch (error) {
            if (error instanceof MailConnectionError) return redirect(`/inbox?mail_error=${error.reason}`);
            logOperationalError('api.mail.callback', error);
            return redirect('/inbox?mail_error=connection');
        }
        return redirect('/inbox');
    };
}

/** For the inbox Server Component, which reads through the API layer (AD-1). */
export async function getMailConnectionStatus(): Promise<MailConnectionStatus> {
    return createMailConnectionService().getStatus(await requireRequestActor());
}
