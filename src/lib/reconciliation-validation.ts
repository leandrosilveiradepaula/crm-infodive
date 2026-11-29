// The model is advisory only. Reject fabricated IDs, repeated entries and
// unsupported confidence. A confidence score never constitutes payment proof.
export function validateReconciliationResponse(input: unknown, installmentIds: string[], statement: string) {
    if (!input || typeof input !== 'object' || !Array.isArray((input as any).matches) || (input as any).matches.length > installmentIds.length) return null;
    const allowed = new Set(installmentIds);
    const seen = new Set<string>();
    const entries = new Set<string>();
    const matches: { installment_id: string; statement_entry: string; confidence: number; reason: string }[] = [];
    for (const m of (input as any).matches) {
        if (!m || typeof m !== 'object' || typeof m.installment_id !== 'string' || !allowed.has(m.installment_id) ||
            seen.has(m.installment_id) || typeof m.statement_entry !== 'string' || !m.statement_entry.trim() ||
            !statement.includes(m.statement_entry) || entries.has(m.statement_entry.trim()) ||
            typeof m.confidence !== 'number' || !Number.isFinite(m.confidence) || m.confidence < 0 || m.confidence > 1 ||
            typeof m.reason !== 'string' || m.reason.length > 2000) return null;
        seen.add(m.installment_id); entries.add(m.statement_entry.trim());
        matches.push({ installment_id:m.installment_id,statement_entry:m.statement_entry,confidence:m.confidence,reason:m.reason });
    }
    return { matches };
}
