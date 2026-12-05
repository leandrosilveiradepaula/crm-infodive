import { roleAllowsPermission } from '../../contracts/permission-matrix';
import type {
    ServiceDeskAccountContext,
    ServiceDeskDetail,
    ServiceDeskTicket,
    ServiceDeskWorkspace,
} from '../../contracts/serviceDesk';
import {
    isUuid,
    requireServiceDeskActor,
    UUID,
    validEscalations,
    validPriorities,
    validSlaReview,
    type TicketPriority,
} from './ServiceDeskShared';

export async function getServiceDeskWorkspace(): Promise<ServiceDeskWorkspace> {
    const { userId, organizationId, admin } = await requireServiceDeskActor();
    const { data, error } = await admin.rpc('crm_sd_workspace_v2', {
        p_actor: userId,
        p_organization: organizationId,
    });
    const tickets = Array.isArray(data?.tickets) ? (data.tickets as ServiceDeskTicket[]) : null;
    const accounts = Array.isArray(data?.accounts) ? (data.accounts as Array<{ id: string; name: string }>) : null;
    if (
        error ||
        data?.success !== true ||
        !tickets ||
        !accounts ||
        data.ticket_count !== tickets.length ||
        data.account_count !== accounts.length ||
        tickets.length > 1000 ||
        accounts.length > 5000 ||
        tickets.some(
            (t) =>
                !t ||
                !UUID.test(t.id) ||
                !validSlaReview(t.sla_review) ||
                !Number.isSafeInteger(t.escalations_pending) ||
                t.escalations_pending < 0 ||
                t.escalations_pending > 3
        ) ||
        accounts.some((a) => !UUID.test(a.id))
    ) {
        throw new Error('Não foi possível confirmar a consulta do Service Desk.');
    }
    return { tickets, accounts };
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
            Array.isArray(data[key])
        )
    ) {
        throw new Error('Não foi possível abrir o histórico deste chamado.');
    }
    return data;
}

export async function acknowledgeServiceDeskEscalation(ticketId: string, escalationId: string) {
    const { userId, organizationId, admin, role } = await requireServiceDeskActor();
    if (
        !roleAllowsPermission(role, 'service_desk:acknowledge_escalation') ||
        !UUID.test(ticketId) ||
        !UUID.test(escalationId)
    ) {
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
        !isUuid(data.acknowledged_by) ||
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
    if (
        error ||
        !isUuid(data?.id) ||
        typeof data.ticket_number !== 'number' ||
        !Number.isSafeInteger(data.ticket_number) ||
        data.ticket_number < 1
    ) {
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
    if (error || !isUuid(data?.id) || data.ticket_id !== input.ticketId) {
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
    if (error || !isUuid(data?.id) || data.ticket_id !== input.ticketId || data.minutes !== input.minutes) {
        throw new Error('Work time rejected');
    }
    return data as { id: string; ticket_id: string; minutes: number };
}
