import { z } from 'zod';
import { CrmApiError } from '../contracts/api-rpc';
import type {
    ContactSuggestionsRefreshResult,
    ListMailMessagesInput,
    MailMessage,
    MailPage,
    SendMailInput,
    SendMailResult,
} from '../contracts/mail';
import type { Actor, ActorTransaction } from '../db/actor';
import { roleAllowsPermission } from '../domain/permission-matrix';
import { fetchMailFolder, fetchMailMessage, GraphUnreachableError, postMail } from '../lib/mail-graph';
import { MailTokenError } from '../lib/microsoft-mail-oauth';
import { createAdminClient } from '../lib/supabase/admin';
import { appendAuditEvent } from '../repositories/audit-events-repository';
import {
    createMailConnectionService,
    MailReconnectRequiredError,
    type MailConnectionService,
} from './MailConnectionService';

const ingestReceiptSchema = z.object({
    success: z.literal(true),
    created: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    processed: z.number().int().nonnegative(),
});

type MailSender = { email: string; name: string };

/** Contact suggestions still live in Supabase until Story 10.6 ports them. */
async function ingestMailSenders(actor: Actor, senders: MailSender[]) {
    return createAdminClient().rpc('crm_ingest_mail_senders', {
        p_org: actor.organizationId, p_actor: actor.userId, p_senders: senders,
    });
}

export interface MailServiceDependencies {
    connection?: Pick<MailConnectionService, 'getAccess'>;
    appendAudit?: typeof appendAuditEvent;
    ingestSenders?: (actor: Actor, senders: MailSender[]) => Promise<{ data: unknown; error: unknown }>;
}

async function reading<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof GraphUnreachableError) throw new CrmApiError('CRM_MAIL_UNAVAILABLE');
        throw error;
    }
}

export function createMailService(deps: MailServiceDependencies = {}) {
    const connection = deps.connection ?? createMailConnectionService();
    const appendAudit = deps.appendAudit ?? appendAuditEvent;
    const ingestSenders = deps.ingestSenders ?? ingestMailSenders;

    function authorize(actor: Actor): Actor {
        if (!roleAllowsPermission(actor.role, 'mail:read')) throw new CrmApiError('CRM_FORBIDDEN');
        return actor;
    }

    async function openMailbox(actor: Actor, tx?: ActorTransaction) {
        authorize(actor);
        const access = async (forceRefresh: boolean) => {
            try {
                return await connection.getAccess(actor, { forceRefresh, tx });
            } catch (error) {
                if (error instanceof MailReconnectRequiredError) throw new CrmApiError('CRM_MAIL_NOT_CONNECTED');
                if (error instanceof MailTokenError) throw new CrmApiError('CRM_MAIL_UNAVAILABLE');
                throw error;
            }
        };
        const current = await access(false);
        return { ...current, renewAccessToken: async () => (await access(true)).accessToken };
    }

    async function list(actor: Actor, { folder, cursor }: ListMailMessagesInput): Promise<MailPage> {
        const mailbox = await openMailbox(actor);
        const page = await reading(() => fetchMailFolder(mailbox, actor, mailbox.connectionId, folder, cursor));
        return { ...page, account: mailbox.account };
    }

    return {
        authorize,
        list,

        async read(actor: Actor, id: string): Promise<MailMessage> {
            const mailbox = await openMailbox(actor);
            return reading(() => fetchMailMessage(mailbox, id));
        },

        /** Runs inside the idempotent transaction: every `CRM_*` 4xx is stored and replayed
         * for the same key, so an unconfirmed send is never repeated by a retry. */
        async send(actor: Actor, tx: ActorTransaction, input: SendMailInput): Promise<SendMailResult> {
            const mailbox = await openMailbox(actor, tx);
            // Written first: nothing leaves if it cannot be audited, and a refusal rolls it back.
            // Recipient, subject and body stay out of the database.
            await appendAudit(tx, {
                action: 'mail.sent', entity: 'profiles', entity_id: actor.userId, before: null, after: null,
            });
            let response: Response;
            try {
                response = await postMail(mailbox, input);
            } catch (error) {
                if (error instanceof GraphUnreachableError) throw new CrmApiError('CRM_MAIL_SEND_UNCONFIRMED');
                throw error;
            }
            if (response.status >= 400 && response.status < 500) {
                throw new CrmApiError('CRM_VALIDATION', 'A Microsoft recusou a mensagem. Confira o destinatário e o texto.');
            }
            if (response.status !== 202) throw new CrmApiError('CRM_MAIL_SEND_UNCONFIRMED');
            return { accepted: true, deliveryConfirmed: false };
        },

        /** Only the sender name and address leave the mailbox, never subject or content. */
        async refreshContactSuggestions(actor: Actor): Promise<ContactSuggestionsRefreshResult> {
            const { emails } = await list(actor, { folder: 'inbox' });
            const senders = [...new Map(emails
                .map(({ sender }) => ({ email: sender.email.trim().toLowerCase(), name: sender.name }))
                .filter(({ email }) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
                .map((sender) => [sender.email, sender] as const)).values()];
            const { data, error } = await ingestSenders(actor, senders);
            const receipt = ingestReceiptSchema.safeParse(data);
            if (error || !receipt.success || receipt.data.processed !== senders.length
                || receipt.data.created + receipt.data.skipped !== receipt.data.processed) {
                throw new CrmApiError('CRM_INTERNAL', 'Gravação das sugestões não confirmada.');
            }
            const { created, skipped, processed } = receipt.data;
            return { created, skipped, processed };
        },
    };
}

export type MailService = ReturnType<typeof createMailService>;
