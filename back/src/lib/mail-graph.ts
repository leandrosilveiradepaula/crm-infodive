import { CrmApiError } from '../contracts/api-rpc';
import type { MailFolder, MailMessage, MailSummary } from '../contracts/mail';
import type { AuthorizedSessionContext } from './auth-server';
import { mailContinuationPath, openMailCursor, sealMailCursor } from './mail-cursor';

/** Microsoft Graph client. Message content only passes through: never stored, never logged. */
const GRAPH = 'https://graph.microsoft.com/v1.0';
const MAIL_FOLDERS: Readonly<Record<MailFolder, string>> = {
    inbox: 'inbox', sent: 'sentitems', drafts: 'drafts', spam: 'junkemail', trash: 'deleteditems',
};
const SUMMARY_FIELDS = 'id,from,sender,subject,bodyPreview,receivedDateTime,sentDateTime,createdDateTime,isRead,categories,hasAttachments';
const BODY_LIMIT = 200_000;

export interface GraphSession {
    accessToken: string;
    renewAccessToken: () => Promise<string>;
}

/** No response arrived: for a send, the message may or may not have left. */
export class GraphUnreachableError extends Error {
    constructor() {
        super('Microsoft Graph unreachable');
        this.name = 'GraphUnreachableError';
    }
}

const invalidAnswer = (message: string) => new CrmApiError('CRM_MAIL_UNAVAILABLE', message);

/** Fixed origin and `/me/` only. Retries once, and only after an explicit 401. */
export async function graphRequest(session: GraphSession, path: string, init: RequestInit = {}): Promise<Response> {
    if (!path.startsWith('/me/') || path.includes('\\') || path.split('?')[0].includes('..')) {
        throw new CrmApiError('CRM_VALIDATION', 'Consulta de e-mail inválida.');
    }
    const execute = async () => {
        try {
            return await fetch(GRAPH + path, {
                ...init, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20_000),
                headers: {
                    'Content-Type': 'application/json',
                    Prefer: 'outlook.body-content-type="text"',
                    Authorization: `Bearer ${session.accessToken}`,
                },
            });
        } catch {
            // The original error is dropped on purpose: it can quote the request.
            throw new GraphUnreachableError();
        }
    };
    let response = await execute();
    if (response.status === 401) {
        session.accessToken = await session.renewAccessToken();
        response = await execute();
    }
    if (response.status === 401 || response.status === 403) {
        throw new CrmApiError('CRM_MAIL_NOT_CONNECTED', 'Reconecte a conta ou revise as permissões Microsoft.');
    }
    if (response.status === 429) {
        throw new CrmApiError('CRM_RATE_LIMITED', 'Limite temporário da Microsoft. Tente novamente mais tarde.');
    }
    return response;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
    const body: unknown = await response.json().catch(() => null);
    if (!body || typeof body !== 'object') throw invalidAnswer('A Microsoft retornou uma resposta inválida.');
    return body as Record<string, unknown>;
}

const bounded = (value: unknown, max: number) => typeof value === 'string' ? value.slice(0, max) : '';

interface RawGraphEmailAddress { name?: unknown; address?: unknown; }
interface RawGraphMessage {
    id?: unknown;
    from?: { emailAddress?: RawGraphEmailAddress } | null;
    sender?: { emailAddress?: RawGraphEmailAddress } | null;
    subject?: unknown;
    bodyPreview?: unknown;
    receivedDateTime?: unknown;
    sentDateTime?: unknown;
    createdDateTime?: unknown;
    isRead?: unknown;
    categories?: unknown;
    hasAttachments?: unknown;
}

export function normalizeMail(input: unknown): MailSummary {
    const row = (input && typeof input === 'object' ? input : {}) as RawGraphMessage;
    const date = row.receivedDateTime ?? row.sentDateTime ?? row.createdDateTime;
    if (typeof row.id !== 'string' || !row.id || row.id.length > 2048
        || typeof date !== 'string' || !Number.isFinite(Date.parse(date))) {
        throw invalidAnswer('A Microsoft retornou uma mensagem inválida.');
    }
    const sender: RawGraphEmailAddress = row.from?.emailAddress ?? row.sender?.emailAddress ?? {};
    return {
        id: row.id,
        sender: {
            name: bounded(sender.name, 500) || bounded(sender.address, 320) || 'Remetente indisponível',
            email: typeof sender.address === 'string' && sender.address.length <= 320 ? sender.address : '',
            avatar: '',
        },
        subject: bounded(row.subject, 1000) || '(Sem assunto)',
        preview: bounded(row.bodyPreview, 1000),
        date,
        read: row.isRead === true,
        labels: Array.isArray(row.categories)
            ? row.categories.filter((item): item is string => typeof item === 'string').slice(0, 30).map((item) => item.slice(0, 100))
            : [],
        hasAttachment: row.hasAttachments === true,
    };
}

export async function fetchMailFolder(session: GraphSession, owner: AuthorizedSessionContext, connectionId: string,
    folder: MailFolder, cursor?: string) {
    const canonical = MAIL_FOLDERS[folder];
    let path = `/me/mailFolders/${canonical}/messages?$top=30&$select=${SUMMARY_FIELDS}&$orderby=receivedDateTime%20desc`;
    if (cursor !== undefined) {
        try {
            path = mailContinuationPath(openMailCursor(owner, connectionId, canonical, cursor), canonical);
        } catch {
            throw new CrmApiError('CRM_VALIDATION', 'Página expirada ou inválida. Atualize as mensagens.');
        }
    }
    const response = await graphRequest(session, path);
    if (response.status !== 200) throw invalidAnswer('Não foi possível carregar a pasta Microsoft.');
    const data = await readJson(response);
    if (!Array.isArray(data.value) || data.value.length > 30) throw invalidAnswer('Lista de mensagens inválida.');
    const emails = data.value.map(normalizeMail);
    if (new Set(emails.map((email) => email.id)).size !== emails.length) throw invalidAnswer('Lista de mensagens inconsistente.');
    const next = data['@odata.nextLink'];
    if (next !== undefined && next !== null && typeof next !== 'string') throw invalidAnswer('Continuação de mensagens inválida.');
    let nextCursor: string | null = null;
    if (next) {
        try {
            mailContinuationPath(next, canonical);
            nextCursor = sealMailCursor(owner, connectionId, canonical, next);
        } catch {
            // The page is real; an unknown destination is simply not followed (`hasMore` stays true).
            nextCursor = null;
        }
    }
    return { emails, hasMore: !!next, nextCursor };
}

export async function fetchMailMessage(session: GraphSession, id: string): Promise<MailMessage> {
    // Opaque Graph ids are encoded as one path segment, never concatenated as URLs.
    const response = await graphRequest(session, `/me/messages/${encodeURIComponent(id)}?$select=${SUMMARY_FIELDS},body`);
    if (response.status === 404) throw new CrmApiError('CRM_NOT_FOUND', 'Mensagem não encontrada.');
    if (response.status !== 200) throw invalidAnswer('Não foi possível abrir a mensagem.');
    const row = await readJson(response);
    const body = row.body as { content?: unknown; contentType?: unknown } | undefined;
    if (row.id !== id || typeof body?.content !== 'string') throw invalidAnswer('Conteúdo da mensagem indisponível.');
    // Never render HTML. A provider ignoring `Prefer` fails explicitly.
    if (String(body.contentType).toLowerCase() !== 'text') {
        throw invalidAnswer('O provedor não retornou o formato de texto solicitado.');
    }
    return { ...normalizeMail(row), body: body.content.slice(0, BODY_LIMIT), truncated: body.content.length > BODY_LIMIT };
}

export function postMail(session: GraphSession, message: { to: string; subject: string; body: string }): Promise<Response> {
    return graphRequest(session, '/me/sendMail', {
        method: 'POST',
        body: JSON.stringify({
            message: {
                subject: message.subject,
                body: { contentType: 'Text', content: message.body },
                toRecipients: [{ emailAddress: { address: message.to } }],
            },
            saveToSentItems: true,
        }),
    });
}
