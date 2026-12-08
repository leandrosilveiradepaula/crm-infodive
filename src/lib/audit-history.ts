export const auditPeriods = ['7', '30', '90', 'all'] as const;
export const auditCategories = ['all', 'auth', 'system', 'security', 'lead', 'deal', 'other'] as const;
export type AuditPeriod = typeof auditPeriods[number];
export type AuditCategory = typeof auditCategories[number];
export type AuditFilters = { period: AuditPeriod; category: AuditCategory; search: string };
export type AuditCursor = { at: string | null; id: string };
export type AuditQuery = AuditFilters & { asOf?: string; before?: AuditCursor };
export const defaultAuditFilters: AuditFilters = { period: '30', category: 'all', search: '' };
export type AuditLog = { id: string; user: string; action: string; details: string | null; category: string | null; timestamp: string | null; ip: string | null };
export type AuditPage = { logs: AuditLog[]; asOf: string; next: AuditCursor | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const validId = (v: unknown): v is string => typeof v === 'string' && uuid.test(v);
const date = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v));
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const nullableText = (v: unknown): v is string | null => v === null || typeof v === 'string';
const invalid = () => new Error('Consulta de auditoria inválida ou não confirmada.');
export function parseAuditQuery(input: unknown = defaultAuditFilters): AuditQuery {
    if (!object(input) || Object.keys(input).some(k => !['period','category','search','asOf','before'].includes(k)) ||
        !auditPeriods.includes(input.period as AuditPeriod) || !auditCategories.includes(input.category as AuditCategory) ||
        typeof input.search !== 'string' || Array.from(input.search).length > 120 || /[\u0000-\u001f\u007f]/.test(input.search)) throw invalid();
    const result: AuditQuery = { period: input.period as AuditPeriod, category: input.category as AuditCategory, search: input.search.trim() };
    if (input.asOf !== undefined) { if (!date(input.asOf)) throw invalid(); result.asOf = input.asOf; }
    if (input.before !== undefined) {
        const before = input.before;
        if (!result.asOf || !object(before) || Object.keys(before).some(k => k !== 'at' && k !== 'id') ||
            !validId(before.id) || !(date(before.at) || (before.at === null && result.period === 'all'))) throw invalid();
        result.before = { id: before.id, at: before.at } as AuditCursor;
    }
    return result;
}
export function parseAuditPage(value: unknown, organizationId: string): AuditPage {
    if (!object(value) || value.success !== true || value.organization_id !== organizationId || !date(value.as_of) ||
        !Array.isArray(value.items) || value.items.length > 50 || typeof value.has_more !== 'boolean' || (value.has_more && value.items.length !== 50)) throw invalid();
    const seen = new Set<string>();
    const logs = value.items.map((row: unknown): AuditLog => {
        if (!object(row) || row.organization_id !== organizationId || !validId(row.id) || seen.has(row.id) ||
            typeof row.user_name !== 'string' || typeof row.action !== 'string' || !nullableText(row.details) || !nullableText(row.category) ||
            !(row.created_at === null || date(row.created_at)) || !nullableText(row.ip_address)) throw invalid();
        seen.add(row.id);
        return { id: row.id, user: row.user_name, action: row.action, details: row.details, category: row.category,
            timestamp: row.created_at, ip: row.ip_address?.trim() && row.ip_address.trim() !== '0.0.0.0' ? row.ip_address : null };
    });
    const last = logs.at(-1);
    return { logs, asOf: value.as_of, next: value.has_more && last ? { id: last.id, at: last.timestamp } : null };
}
