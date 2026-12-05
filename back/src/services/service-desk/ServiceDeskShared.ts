import { requireAuthorizedActor, type AuthorizedActorContext } from '../../lib/server-authorization';
import type { ServiceDeskEscalation, ServiceDeskSlaReview } from '../../contracts/serviceDesk';

export type TicketPriority = 'low' | 'normal' | 'high' | 'urgent';
export type KnowledgeStatus = 'draft' | 'in_review' | 'published' | 'archived';
export type KnowledgeVisibility = 'tenant' | 'private' | 'public';
export type AttachmentRequest = { ticketId: string; filename: string; mimeType: string; size: number };
export type ServiceDeskRole = 'admin' | 'manager' | 'support';
export type ServiceDeskActor = AuthorizedActorContext & { role: ServiceDeskRole };

export const validPriorities = new Set<string>(['low', 'normal', 'high', 'urgent']);
export const knowledgeStates = new Set<string>(['draft', 'in_review', 'published', 'archived']);
export const knowledgeVisibilities = new Set<string>(['tenant', 'private', 'public']);
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
    return typeof value === 'string' && UUID.test(value);
}

export function validSlaReview(value: unknown): value is ServiceDeskSlaReview | null {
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

export function validEscalations(value: unknown): value is ServiceDeskEscalation[] {
    if (!Array.isArray(value) || value.length > 3) return false;
    const date = (v: unknown) => typeof v === 'string' && Number.isFinite(Date.parse(v));
    const milestones = new Set<string>();
    for (const item of value) {
        if (!item || typeof item !== 'object') return false;
        const e = item as Record<string, unknown>;
        if (
            !isUuid(e.id) ||
            !isUuid(e.recipient_id) ||
            typeof e.recipient !== 'string' ||
            typeof e.milestone !== 'string' ||
            !['first_response', 'update', 'resolution'].includes(e.milestone) ||
            !date(e.due_at) ||
            !date(e.created_at)
        ) {
            return false;
        }
        const ackOk =
            e.acknowledged_at === null
                ? e.acknowledged_by === null && e.acknowledger === null
                : date(e.acknowledged_at) &&
                  isUuid(e.acknowledged_by) &&
                  typeof e.acknowledger === 'string';
        if (!ackOk) return false;
        milestones.add(e.milestone);
    }
    return milestones.size === value.length;
}

export async function requireServiceDeskActor(): Promise<ServiceDeskActor> {
    const actor = await requireAuthorizedActor(
        'service_desk:access',
        'Forbidden: CRM Service Desk role required'
    );
    return actor as ServiceDeskActor;
}
