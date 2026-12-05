import { requireSessionContext } from '../lib/auth-server';
import { createAdminClient } from '../lib/supabase/admin';
import type {
    ServiceDeskTicket,
    ServiceDeskAccountContext,
    ServiceDeskDetail,
    ServiceDeskWorkspace,
    ServiceDeskSlaReview,
    ServiceDeskEscalation,
} from '../contracts/serviceDesk';

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type KnowledgeStatus = 'draft' | 'in_review' | 'published' | 'archived';
export type KnowledgeVisibility = 'tenant' | 'private' | 'public';
export type AttachmentRequest = { ticketId: string; filename: string; mimeType: string; size: number };

const validPriorities = new Set<string>(['low', 'normal', 'high', 'urgent']);
const knowledgeStates = new Set<string>(['draft', 'in_review', 'published', 'archived']);
const knowledgeVisibilities = new Set<string>(['tenant', 'private', 'public']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validSlaReview(value: unknown): value is ServiceDeskSlaReview | null {
    if (value === null) return true;
    if (!value || typeof value !== 'object') return false;
    const r = value as Record<string, unknown>;
    const isDate = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
    if (!isDate(r.checked_at) || typeof r.needs_attention !== 'boolean') return false;
    const states = ['pending', 'overdue', 'recorded_on_time', 'recorded_late', 'review_required'];
    const attention = ['overdue', 'recorded_late', 'review_required'];
    let needs = false;
    for (const key of ['first_response', 'update', 'resolution']) {
        if (!r[key] || typeof r[key] !== 'object') return false;
        const m = r[key] as Record<string, unknown>;
        if (
            !isDate(m.due_at) ||
            (m.evidence_at !== null && !isDate(m.evidence_at)) ||
            typeof m.state !== 'string' ||
            !states.includes(m.state)
        ) {
            return false;
        }
        needs = needs || attention.includes(m.state);
    }
    return r.needs_attention === needs;
}

function validEscalations(value: unknown): value is ServiceDeskEscalation[] {
    if (!Array.isArray(value) || value.length > 3) return false;
    const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
    return (
        value.every(
            (e) =>
                e &&
                UUID.test(e.id) &&
                UUID.test(e.recipient_id) &&
                typeof e.recipient === 'string' &&
                ['first_response', 'update', 'resolution'].includes(e.milestone) &&
                date(e.due_at) &&
                date(e.created_at) &&
                (e.acknowledged_at === null
                    ? e.acknowledged_by === null && e.acknowledger === null
                    : date(e.acknowledged_at) &&
                      UUID.test(e.acknowledged_by) &&
                      typeof e.acknowledger === 'string'),
        ) && new Set(value.map((e) => e.milestone)).size === value.length
    );
}

async function requireServiceDeskActor() {
    const session = await requireSessionContext();
    const admin = createAdminClient();
    const { data: profile, error } = await admin
        .from('profiles')
        .select('id,role,status,organization_id')
        .eq('id', session.userId)
        .eq('organization_id', session.organizationId)
        .maybeSingle();
    if (
        error ||
        !profile ||
        profile.status !== 'active' ||
        !['admin', 'manager', 'support'].includes(profile.role) ||
        profile.organization_id !== session.organizationId
    ) {
        throw new Error('Forbidden: CRM Service Desk role required');
    }
    return { ...session, admin, role: profile.role as 'admin' | 'manager' | 'support' };
}

export async function getServiceDeskWorkspace(): Promise<ServiceDeskWorkspace> {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_workspace_v2', {
        p_actor: userId,
        p_organization: organizationId,
    });
    if (
        error ||
        data?.success !== true ||
        !Array.isArray(data.tickets) ||
        !Array.isArray(data.accounts) ||
        data.ticket_count !== data.tickets.length ||
        data.account_count !== data.accounts.length ||
        data.tickets.length > 1000 ||
        data.accounts.length > 5000 ||
        data.tickets.some(
            (t: ServiceDeskTicket) =>
                !t ||
                !UUID.test(t.id) ||
                !validSlaReview(t.sla_review) ||
                !Number.isSafeInteger(t.escalations_pending) ||
                t.escalations_pending < 0 ||
                t.escalations_pending > 3,
        ) ||
        data.accounts.some((a: { id: string }) => !UUID.test(a.id))
    ) {
        throw new Error('Não foi possível confirmar a consulta do Service Desk.');
    }
    return { tickets: data.tickets, accounts: data.accounts };
}

export async function getServiceDeskAccountContext(accountId: string): Promise<ServiceDeskAccountContext> {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    if (!UUID.test(accountId)) throw new Error('Cliente inválido.');
    const { data, error } = await admin.rpc('crm_sd_account_context_v2', {
        p_actor: userId,
        p_organization: organizationId,
        p_account: accountId,
    });
    if (
        error ||
        data?.success !== true ||
        data.account_id !== accountId ||
        !Array.isArray(data.contracts) ||
        !Array.isArray(data.assets) ||
        data.contracts.some((c: { id: string; eligible: boolean }) => !UUID.test(c.id) || typeof c.eligible !== 'boolean') ||
        data.assets.some((a: { id: string }) => !UUID.test(a.id))
    ) {
        throw new Error('Contexto de pós-venda indisponível.');
    }
    return data;
}

export async function getServiceDeskTicketDetail(id: string): Promise<ServiceDeskDetail> {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    if (!UUID.test(id)) throw new Error('Chamado inválido.');
    const { data, error } = await admin.rpc('crm_sd_ticket_detail_v2', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: id,
    });
    if (
        error ||
        data?.success !== true ||
        data.id !== id ||
        data.actor_id !== userId ||
        !UUID.test(data.account_id) ||
        !Number.isSafeInteger(data.total_minutes) ||
        data.total_minutes < 0 ||
        !validSlaReview(data.sla_review) ||
        (data.sla === null) !== (data.sla_review === null) ||
        !validEscalations(data.escalations) ||
        !['comments', 'time_entries', 'events', 'attachments', 'knowledge', 'assignees'].every((key) =>
            Array.isArray(data[key]),
        )
    ) {
        throw new Error('Não foi possível abrir o histórico deste chamado.');
    }
    return data;
}

export async function acknowledgeServiceDeskEscalation(ticketId: string, escalationId: string) {
    const { userId, organizationId, admin, role } = await requireServiceDeskActor();
    if (!['admin', 'manager'].includes(role) || !UUID.test(ticketId) || !UUID.test(escalationId)) {
        throw new Error('Confirmação de ciência não autorizada.');
    }
    const { data, error } = await admin.rpc('crm_sd_acknowledge_escalation', {
        p_organization: organizationId,
        p_actor: userId,
        p_ticket: ticketId,
        p_escalation: escalationId,
    });
    if (
        error ||
        data?.success !== true ||
        data.id !== escalationId ||
        data.ticket_id !== ticketId ||
        typeof data.acknowledged_at !== 'string' ||
        !Number.isFinite(Date.parse(data.acknowledged_at)) ||
        !UUID.test(data.acknowledged_by) ||
        typeof data.replayed !== 'boolean' ||
        (!data.replayed && data.acknowledged_by !== userId)
    ) {
        throw new Error('Ciência não confirmada. Atualize o histórico.');
    }
    return data as {
        success: true;
        id: string;
        ticket_id: string;
        acknowledged_at: string;
        acknowledged_by: string;
        replayed: boolean;
    };
}

export async function assignServiceDeskTicket(input: {
    id: string;
    expected: string | null;
    assignee: string | null;
}) {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    if (
        !input ||
        !UUID.test(input.id) ||
        (input.expected !== null && !UUID.test(input.expected)) ||
        (input.assignee !== null && !UUID.test(input.assignee))
    ) {
        throw new Error('Responsável inválido.');
    }
    const { data, error } = await admin.rpc('crm_sd_assign_ticket_v2', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.id,
        p_expected: input.expected,
        p_assignee: input.assignee,
    });
    if (error || data?.success !== true || data.id !== input.id || data.assignee_id !== input.assignee) {
        throw new Error('Atribuição não confirmada. Atualize o chamado e revise as permissões.');
    }
    return data as { success: true; id: string; assignee_id: string | null };
}

export async function listServiceDeskTickets() {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_list_tickets_v1', {
        p_actor: userId,
        p_organization: organizationId,
    });
    if (error || !Array.isArray(data)) throw new Error('Service Desk unavailable');
    return data as Array<{
        id: string;
        ticket_number: number;
        subject: string;
        status: string;
        priority: TicketPriority;
        account_name: string;
        contract_title: string | null;
        created_at: string;
    }>;
}

export async function listServiceDeskAccounts() {
    const { organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin
        .from('accounts')
        .select('id,name')
        .eq('organization_id', organizationId)
        .order('name')
        .limit(100);
    if (error) throw new Error('CRM accounts unavailable');
    return (data || []) as Array<{ id: string; name: string }>;
}

export async function listServiceDeskContracts(accountId: string) {
    if (!UUID.test(accountId)) throw new Error('Invalid CRM account');
    const { organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin
        .from('service_contracts')
        .select('id,title')
        .eq('organization_id', organizationId)
        .eq('account_id', accountId)
        .limit(100);
    if (error) throw new Error('CRM service contracts unavailable');
    return (data || []) as Array<{ id: string; title: string }>;
}

export async function createServiceDeskTicket(input: {
    accountId: string;
    contractId?: string | null;
    subject: string;
    description?: string;
    priority: TicketPriority;
}) {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    if (
        !input ||
        !UUID.test(input.accountId) ||
        (input.contractId != null && !UUID.test(input.contractId)) ||
        typeof input.subject !== 'string' ||
        input.subject.trim().length < 3 ||
        input.subject.trim().length > 240 ||
        (input.description !== undefined &&
            (typeof input.description !== 'string' || input.description.length > 5000)) ||
        !validPriorities.has(input.priority)
    ) {
        throw new Error('Invalid ticket request');
    }
    const { data, error } = await admin.rpc('crm_sd_create_ticket_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_account: input.accountId,
        p_contract: input.contractId || null,
        p_subject: input.subject.trim(),
        p_description: input.description || null,
        p_priority: input.priority,
    });
    if (error || !UUID.test(data?.id || '') || !Number.isSafeInteger(data.ticket_number) || data.ticket_number < 1) {
        throw new Error('CRM Service Desk ticket creation failed');
    }
    return data as { id: string; ticket_number: number };
}

export async function transitionServiceDeskTicket(input: {
    id: string;
    expected: string;
    next: string;
}) {
    if (
        !input ||
        !UUID.test(input.id) ||
        !/^[a-z][a-z0-9_]{1,31}$/.test(input.expected) ||
        !/^[a-z][a-z0-9_]{1,31}$/.test(input.next)
    ) {
        throw new Error('Invalid ticket transition request');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_transition_ticket_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.id,
        p_expected: input.expected,
        p_next: input.next,
    });
    if (error || data?.id !== input.id || data.status !== input.next) {
        throw new Error('CRM Service Desk transition failed');
    }
    return data as { id: string; status: string };
}

export async function addServiceDeskComment(input: {
    ticketId: string;
    body: string;
    visibility: 'public' | 'internal';
}) {
    if (
        !input ||
        !UUID.test(input.ticketId) ||
        typeof input.body !== 'string' ||
        input.body.trim().length < 1 ||
        input.body.trim().length > 5000 ||
        !['public', 'internal'].includes(input.visibility)
    ) {
        throw new Error('Invalid ticket comment');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_add_comment_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.ticketId,
        p_body: input.body.trim(),
        p_visibility: input.visibility,
    });
    if (error || !UUID.test(data?.id || '') || data.ticket_id !== input.ticketId) {
        throw new Error('Comment rejected');
    }
    return data as { id: string; ticket_id: string };
}

export async function recordServiceDeskTime(input: {
    ticketId: string;
    minutes: number;
    description: string;
}) {
    if (
        !input ||
        !UUID.test(input.ticketId) ||
        !Number.isInteger(input.minutes) ||
        input.minutes < 1 ||
        input.minutes > 1440 ||
        typeof input.description !== 'string' ||
        input.description.trim().length < 1 ||
        input.description.trim().length > 5000
    ) {
        throw new Error('Invalid work time');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_record_time_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.ticketId,
        p_minutes: input.minutes,
        p_description: input.description.trim(),
    });
    if (error || !UUID.test(data?.id || '') || data.ticket_id !== input.ticketId || data.minutes !== input.minutes) {
        throw new Error('Work time rejected');
    }
    return data as { id: string; ticket_id: string; minutes: number };
}

export async function listServiceDeskKnowledge() {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_list_knowledge_v1', {
        p_actor: userId,
        p_organization: organizationId,
    });
    if (error || !Array.isArray(data)) throw new Error('Knowledge unavailable');
    return data as Array<{
        id: string;
        title: string;
        content: string;
        revision: number;
        status: KnowledgeStatus;
        visibility: KnowledgeVisibility;
        author_user_id: string;
        updated_at: string;
    }>;
}

export async function createServiceDeskKnowledge(input: {
    accountId?: string | null;
    title: string;
    content: string;
    visibility: KnowledgeVisibility;
}) {
    if (
        !input ||
        (input.accountId != null && !UUID.test(input.accountId)) ||
        typeof input.title !== 'string' ||
        input.title.trim().length < 3 ||
        input.title.trim().length > 240 ||
        typeof input.content !== 'string' ||
        input.content.trim().length < 1 ||
        input.content.trim().length > 100000 ||
        !knowledgeVisibilities.has(input.visibility)
    ) {
        throw new Error('Invalid knowledge content');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_create_knowledge_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_account: input.accountId || null,
        p_title: input.title.trim(),
        p_content: input.content.trim(),
        p_visibility: input.visibility,
    });
    if (error || !UUID.test(data?.id || '') || data.revision !== 1 || data.status !== 'draft') {
        throw new Error('Knowledge creation denied');
    }
    return data as { id: string; revision: number; status: KnowledgeStatus };
}

export async function updateServiceDeskKnowledge(input: {
    id: string;
    expectedRevision: number;
    title: string;
    content: string;
    visibility: KnowledgeVisibility;
}) {
    if (
        !input ||
        !UUID.test(input.id) ||
        !Number.isInteger(input.expectedRevision) ||
        input.expectedRevision < 1 ||
        typeof input.title !== 'string' ||
        input.title.trim().length < 3 ||
        input.title.trim().length > 240 ||
        typeof input.content !== 'string' ||
        input.content.trim().length < 1 ||
        input.content.trim().length > 100000 ||
        !knowledgeVisibilities.has(input.visibility)
    ) {
        throw new Error('Invalid knowledge revision');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_update_knowledge_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_article: input.id,
        p_expected: input.expectedRevision,
        p_title: input.title.trim(),
        p_content: input.content.trim(),
        p_visibility: input.visibility,
    });
    if (
        error ||
        data?.id !== input.id ||
        data.revision !== input.expectedRevision + 1 ||
        !['draft', 'in_review'].includes(data.status)
    ) {
        throw new Error('Knowledge edit denied');
    }
    return data as { id: string; revision: number; status: KnowledgeStatus };
}

export async function transitionServiceDeskKnowledge(input: {
    id: string;
    expectedRevision: number;
    next: KnowledgeStatus;
}) {
    if (
        !input ||
        !UUID.test(input.id) ||
        !Number.isInteger(input.expectedRevision) ||
        input.expectedRevision < 1 ||
        !knowledgeStates.has(input.next)
    ) {
        throw new Error('Invalid knowledge transition');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_transition_knowledge_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_article: input.id,
        p_expected: input.expectedRevision,
        p_next: input.next,
    });
    if (
        error ||
        data?.id !== input.id ||
        data.revision !== input.expectedRevision + 1 ||
        data.status !== input.next
    ) {
        throw new Error('Knowledge transition denied');
    }
    return data as { id: string; revision: number; status: KnowledgeStatus };
}

export async function linkServiceDeskKnowledge(input: { ticketId: string; articleId: string }) {
    if (!input || !UUID.test(input.ticketId) || !UUID.test(input.articleId)) {
        throw new Error('Invalid ticket-knowledge relationship');
    }
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_link_knowledge_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.ticketId,
        p_article: input.articleId,
    });
    if (error || data?.article_id !== input.articleId || data.ticket_id !== input.ticketId) {
        throw new Error('Knowledge link denied');
    }
    return data as { ticket_id: string; article_id: string };
}

const attachmentTypes: Record<string, string> = {
    'application/pdf': 'pdf',
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'text/plain': 'txt',
};

export async function listServiceDeskAttachments(ticketId: string) {
    if (!UUID.test(ticketId)) throw new Error('Invalid ticket');
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_list_attachments_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: ticketId,
    });
    if (error || !Array.isArray(data)) throw new Error('Attachments unavailable');
    return data as Array<{
        id: string;
        filename: string;
        mime_type: string;
        file_size: number;
        created_at: string;
    }>;
}

const allowedAttachmentSize = 5 * 1024 * 1024;

function validateAttachmentRequest(input: AttachmentRequest) {
    if (
        !input ||
        !UUID.test(input.ticketId) ||
        typeof input.filename !== 'string' ||
        input.filename.trim().length < 1 ||
        input.filename.length > 255 ||
        !Number.isInteger(input.size) ||
        input.size < 1 ||
        input.size > allowedAttachmentSize ||
        typeof input.mimeType !== 'string' ||
        !Object.hasOwn(attachmentTypes, input.mimeType)
    ) {
        throw new Error('Invalid attachment');
    }
}

/** Issues a path-scoped signed upload URL and token only after CRM profile and
 * ticket authorization. File bytes go directly browser -> private CRM Storage.
 */
export async function requestServiceDeskAttachmentUpload(input: AttachmentRequest) {
    validateAttachmentRequest(input);
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data: allowed, error: permissionError } = await admin.rpc(
        'crm_sd_check_attachment_ticket_v1',
        {
            p_actor: userId,
            p_organization: organizationId,
            p_ticket: input.ticketId,
        },
    );
    if (permissionError || allowed !== true) throw new Error('Attachment forbidden');
    const path =
        'service-desk/' +
        organizationId +
        '/' +
        input.ticketId +
        '/' +
        crypto.randomUUID() +
        '.' +
        attachmentTypes[input.mimeType];
    const { data: uploadData, error } = await admin.storage
        .from('documents')
        .createSignedUploadUrl(path, { upsert: false });
    if (error || !uploadData?.token || !uploadData?.signedUrl) {
        throw new Error('Private upload authorization unavailable');
    }
    return { path, token: uploadData.token, signedUrl: uploadData.signedUrl };
}

/** Final registration requires a fresh CRM session, original ticket scope,
 * and independently inspected Storage bytes before the database is updated.
 */
export async function completeServiceDeskAttachmentUpload(input: AttachmentRequest & { path: string }) {
    validateAttachmentRequest(input);
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const prefix = 'service-desk/' + organizationId + '/' + input.ticketId + '/';
    const suffix = attachmentTypes[input.mimeType];
    const filename =
        typeof input.path === 'string' && input.path.startsWith(prefix)
            ? input.path.slice(prefix.length)
            : '';
    if (
        !new RegExp(
            '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.' + suffix + '$',
        ).test(filename)
    ) {
        throw new Error('Invalid attachment path');
    }
    const { data: allowed, error: permissionError } = await admin.rpc(
        'crm_sd_check_attachment_ticket_v1',
        {
            p_actor: userId,
            p_organization: organizationId,
            p_ticket: input.ticketId,
        },
    );
    if (permissionError || allowed !== true) throw new Error('Attachment forbidden');
    const { data: info, error: infoError } = await admin.storage.from('documents').info(input.path);
    if (
        infoError ||
        !info ||
        info.size !== input.size ||
        info.size > allowedAttachmentSize ||
        info.contentType !== input.mimeType
    ) {
        throw new Error('Uploaded attachment metadata mismatch');
    }
    const { data, error } = await admin.rpc('crm_sd_register_attachment_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_ticket: input.ticketId,
        p_object_key: input.path,
        p_filename: input.filename,
        p_mime: input.mimeType,
        p_size: input.size,
    });
    // Do NOT delete on DB failure: an idempotent retry must never destroy a
    // previously registered file. Orphan reconciliation is a separate concern.
    if (error || !UUID.test(data?.id || '') || data.ticket_id !== input.ticketId) {
        throw new Error('Attachment registration failed');
    }
    return data as { id: string; ticket_id: string };
}

export async function getServiceDeskAttachmentUrl(attachmentId: string) {
    if (!UUID.test(attachmentId)) throw new Error('Invalid attachment ID');
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_attachment_path_v1', {
        p_actor: userId,
        p_organization: organizationId,
        p_attachment: attachmentId,
    });
    if (
        error ||
        typeof data?.object_key !== 'string' ||
        !data.object_key.startsWith('service-desk/' + organizationId + '/')
    ) {
        throw new Error('Attachment forbidden');
    }
    const { data: signed, error: signError } = await admin.storage
        .from('documents')
        .createSignedUrl(data.object_key, 60);
    if (signError || !signed?.signedUrl) throw new Error('Private download failed');
    return signed.signedUrl as string;
}
