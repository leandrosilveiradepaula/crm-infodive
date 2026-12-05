import type {
    ServiceDeskAccountContext,
    ServiceDeskDetail,
    ServiceDeskWorkspace,
} from '@crm/back/contracts/serviceDesk';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/service-desk';

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type KnowledgeStatus = 'draft' | 'in_review' | 'published' | 'archived';
export type KnowledgeVisibility = 'tenant' | 'private' | 'public';
export type AttachmentRequest = {
    ticketId: string;
    filename: string;
    mimeType: string;
    size: number;
};

export async function getServiceDeskWorkspace(): Promise<ServiceDeskWorkspace> {
    return callDomainApi<ServiceDeskWorkspace>(ENDPOINT, 'getServiceDeskWorkspace', []);
}

export async function getServiceDeskAccountContext(
    accountId: string,
): Promise<ServiceDeskAccountContext> {
    return callDomainApi<ServiceDeskAccountContext>(ENDPOINT, 'getServiceDeskAccountContext', [
        accountId,
    ]);
}

export async function getServiceDeskTicketDetail(id: string): Promise<ServiceDeskDetail> {
    return callDomainApi<ServiceDeskDetail>(ENDPOINT, 'getServiceDeskTicketDetail', [id]);
}

export async function acknowledgeServiceDeskEscalation(
    ticketId: string,
    escalationId: string,
): Promise<{
    success: true;
    id: string;
    ticket_id: string;
    acknowledged_at: string;
    acknowledged_by: string;
    replayed: boolean;
}> {
    return callDomainApi(ENDPOINT, 'acknowledgeServiceDeskEscalation', [ticketId, escalationId]);
}

export async function assignServiceDeskTicket(input: {
    id: string;
    expected: string | null;
    assignee: string | null;
}): Promise<{ success: true; id: string; assignee_id: string | null }> {
    return callDomainApi(ENDPOINT, 'assignServiceDeskTicket', [input]);
}

export async function listServiceDeskTickets(): Promise<
    Array<{
        id: string;
        ticket_number: number;
        subject: string;
        status: string;
        priority: TicketPriority;
        account_name: string;
        contract_title: string | null;
        created_at: string;
    }>
> {
    return callDomainApi(ENDPOINT, 'listServiceDeskTickets', []);
}

export async function listServiceDeskAccounts(): Promise<Array<{ id: string; name: string }>> {
    return callDomainApi(ENDPOINT, 'listServiceDeskAccounts', []);
}

export async function listServiceDeskContracts(
    accountId: string,
): Promise<Array<{ id: string; title: string }>> {
    return callDomainApi(ENDPOINT, 'listServiceDeskContracts', [accountId]);
}

export async function createServiceDeskTicket(input: {
    accountId: string;
    contractId?: string | null;
    subject: string;
    description?: string;
    priority: TicketPriority;
}): Promise<{ id: string; ticket_number: number }> {
    return callDomainApi(ENDPOINT, 'createServiceDeskTicket', [input]);
}

export async function transitionServiceDeskTicket(input: {
    id: string;
    expected: string;
    next: string;
}): Promise<{ id: string; status: string }> {
    return callDomainApi(ENDPOINT, 'transitionServiceDeskTicket', [input]);
}

export async function addServiceDeskComment(input: {
    ticketId: string;
    body: string;
    visibility: 'public' | 'internal';
}): Promise<{ id: string; ticket_id: string }> {
    return callDomainApi(ENDPOINT, 'addServiceDeskComment', [input]);
}

export async function recordServiceDeskTime(input: {
    ticketId: string;
    minutes: number;
    description: string;
}): Promise<{ id: string; ticket_id: string; minutes: number }> {
    return callDomainApi(ENDPOINT, 'recordServiceDeskTime', [input]);
}

export async function listServiceDeskKnowledge(): Promise<
    Array<{
        id: string;
        title: string;
        content: string;
        revision: number;
        status: KnowledgeStatus;
        visibility: KnowledgeVisibility;
        author_user_id: string;
        updated_at: string;
    }>
> {
    return callDomainApi(ENDPOINT, 'listServiceDeskKnowledge', []);
}

export async function createServiceDeskKnowledge(input: {
    accountId?: string | null;
    title: string;
    content: string;
    visibility: KnowledgeVisibility;
}): Promise<{ id: string; revision: number; status: KnowledgeStatus }> {
    return callDomainApi(ENDPOINT, 'createServiceDeskKnowledge', [input]);
}

export async function updateServiceDeskKnowledge(input: {
    id: string;
    expectedRevision: number;
    title: string;
    content: string;
    visibility: KnowledgeVisibility;
}): Promise<{ id: string; revision: number; status: KnowledgeStatus }> {
    return callDomainApi(ENDPOINT, 'updateServiceDeskKnowledge', [input]);
}

export async function transitionServiceDeskKnowledge(input: {
    id: string;
    expectedRevision: number;
    next: KnowledgeStatus;
}): Promise<{ id: string; revision: number; status: KnowledgeStatus }> {
    return callDomainApi(ENDPOINT, 'transitionServiceDeskKnowledge', [input]);
}

export async function linkServiceDeskKnowledge(input: {
    ticketId: string;
    articleId: string;
}): Promise<{ ticket_id: string; article_id: string }> {
    return callDomainApi(ENDPOINT, 'linkServiceDeskKnowledge', [input]);
}

export async function listServiceDeskAttachments(
    ticketId: string,
): Promise<
    Array<{
        id: string;
        filename: string;
        mime_type: string;
        file_size: number;
        created_at: string;
    }>
> {
    return callDomainApi(ENDPOINT, 'listServiceDeskAttachments', [ticketId]);
}

export async function requestServiceDeskAttachmentUpload(
    input: AttachmentRequest,
): Promise<{ path: string; token: string; signedUrl: string }> {
    return callDomainApi(ENDPOINT, 'requestServiceDeskAttachmentUpload', [input]);
}

export async function completeServiceDeskAttachmentUpload(
    input: AttachmentRequest & { path: string },
): Promise<{ id: string; ticket_id: string }> {
    return callDomainApi(ENDPOINT, 'completeServiceDeskAttachmentUpload', [input]);
}

export async function getServiceDeskAttachmentUrl(attachmentId: string): Promise<string> {
    return callDomainApi<string>(ENDPOINT, 'getServiceDeskAttachmentUrl', [attachmentId]);
}
