import {
    getMailMessageArgsSchema,
    listMailMessagesArgsSchema,
    mailNoArgsSchema,
    sendMailArgsSchema,
    type ListMailMessagesInput,
    type MailConnectionStatus,
    type SendMailInput,
} from '../contracts/mail';
import { MICROSOFT_CALLBACK_PATH } from '../contracts/auth';
import type { Actor, ActorTransaction, withActor } from '../db/actor';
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
import { createContactSuggestionService, type ContactSuggestionService } from '../services/ContactSuggestionService';
import { createMailService, type MailService } from '../services/MailService';
import { contactSuggestionOperations } from './contact-suggestions';
import { createDomainRpcHandler, declareRpcOperation } from './rpc-handler';

const INTENT_COOKIE = 'crm_mail_oauth';

export interface MailApiDependencies {
    requestActor?: () => Promise<Actor>;
    connection?: MailConnectionService;
    mailbox?: MailService;
    suggestions?: ContactSuggestionService;
    env?: Record<string, string | undefined>;
    withActor?: typeof withActor;
}

const isSecureOrigin = (url: string) => url.startsWith('https://');

/** `POST /api/crm/mail`: connection and mailbox. Every operation checks `Origin`, reads included (FR-33). */
export function createMailApi(deps: MailApiDependencies = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const connection = deps.connection ?? createMailConnectionService();
    const mailbox = deps.mailbox ?? createMailService({ connection });
    const suggestions = deps.suggestions
        ?? createContactSuggestionService({ mailbox, runWithActor: deps.withActor });

    return async function handleMailRequest(request: Request): Promise<Response> {
        // One resolution per request: the idempotent send receives only the transaction,
        // and resolving again inside it would take a second database connection.
        let resolved: Promise<Actor> | undefined;
        const actor = () => (resolved ??= requestActor());

        return createDomainRpcHandler('mail', {
            getConnection: declareRpcOperation({
                kind: 'read', schema: mailNoArgsSchema,
                handler: async () => connection.getStatus(await actor()),
            }),
            connect: declareRpcOperation({
                kind: 'write', schema: mailNoArgsSchema,
                handler: async () => {
                    const { url, intent } = await connection.startConnection(await actor());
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
                handler: async () => connection.disconnect(await actor()),
            }),
            listMessages: declareRpcOperation({
                kind: 'read', schema: listMailMessagesArgsSchema,
                handler: async (input: ListMailMessagesInput) => mailbox.list(await actor(), input),
            }),
            getMessage: declareRpcOperation({
                kind: 'read', schema: getMailMessageArgsSchema,
                handler: async (id: string) => mailbox.read(await actor(), id),
            }),
            sendMessage: declareRpcOperation({
                kind: 'write', schema: sendMailArgsSchema,
                idempotency: { authorize: async () => mailbox.authorize(await actor()) },
                handler: async (tx: ActorTransaction, input: SendMailInput) => mailbox.send(await actor(), tx, input),
            }),
            ...contactSuggestionOperations(actor, suggestions),
        }, { withActor: deps.withActor, requireOriginOnReads: true })(request);
    };
}

export const handleMailApi = createMailApi();

/** Return from the Microsoft consent screen. Always answers with a redirect inside the CRM. */
export function createMailOAuthCallback(deps: MailApiDependencies = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const connection = deps.connection ?? createMailConnectionService();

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
            await connection.completeConnection(actor, {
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
