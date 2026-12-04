/** Fixed commercial identities: presentation order must never change stage semantics. */
export const DEFAULT_PIPELINE_ORDER = ['qualification', 'proposal', 'negotiation', 'won', 'lost'] as const;
export type PipelineStageId = typeof DEFAULT_PIPELINE_ORDER[number];
export const PIPELINE_STAGE_LABELS: Readonly<Record<PipelineStageId, string>> = {
    qualification: 'Qualificação', proposal: 'Proposta', negotiation: 'Negociação', won: 'Ganho', lost: 'Perdido',
};
export type PipelineOrderSnapshot = { order: PipelineStageId[]; revision: string | null; canManage: boolean };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function isPipelineOrder(value: unknown): value is PipelineStageId[] {
    return Array.isArray(value) && value.length === DEFAULT_PIPELINE_ORDER.length &&
        new Set(value).size === value.length && value.every(id => DEFAULT_PIPELINE_ORDER.some(known => id === known));
}
export function isPipelineRevision(value: unknown): value is string | null {
    return value === null || (typeof value === 'string' && UUID.test(value));
}
export function samePipelineOrder(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id, index) => id === b[index]);
}
export function parsePipelineOrderReceipt(value: unknown): PipelineOrderSnapshot {
    if (!value || typeof value !== 'object') throw new Error('Configuração do funil não confirmada.');
    const r = value as Record<string, unknown>;
    if (r.success !== true || !isPipelineOrder(r.order) || !isPipelineRevision(r.revision) ||
        typeof r.can_manage !== 'boolean' || (r.revision === null && !samePipelineOrder(r.order, DEFAULT_PIPELINE_ORDER))) {
        throw new Error('Configuração do funil não confirmada.');
    }
    return { order: [...r.order], revision: r.revision, canManage: r.can_manage };
}
