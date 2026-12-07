/** Server-side response metadata only. Never include requests, bodies, raw errors,
 * tenant/user identifiers, URLs, secrets or external provider payloads. */
export const operationalNames = [
    'health.readiness', 'mail.sync.read', 'mail.sync.contacts', 'mail.send',
    'mail.disconnect', 'mail.message', 'mail.page', 'assistant.summary',
    'assistant.ask', 'sales.alerts.read', 'sales.alerts.refresh', 'sales.reconcile',
    'proposal.draft.save', 'proposal.pdf.generate', 'contract.pdf.read',
    'ai.deal-analysis', 'ai.lead-enrichment', 'ai.product-extraction', 'ai.model-list',
    'ai.company-extraction', 'ai.signature-extraction', 'ai.proposal-content', 'ai.hardware-specs',
    'ai.customer-import', 'activities.recommendations',
] as const;
export type OperationalName = typeof operationalNames[number];

export async function observeApi<T extends Response>(operation: OperationalName, handler: () => Promise<T>): Promise<T> {
    const requestId = crypto.randomUUID();
    const start = performance.now();
    function record(status: number | null, outcome: 'response' | 'exception') {
        // Telemetry must not turn a confirmed write into a failed response.
        try {
            const event = JSON.stringify({ event: 'crm.api', version: 1, operation,
                requestId, status, outcome, durationMs: Math.max(0, Math.round(performance.now() - start)) });
            if (outcome === 'exception' || (status !== null && status >= 500)) console.error(event);
            else console.info(event);
        } catch { /* logging availability is not a business transaction */ }
    }
    try {
        const response = await handler();
        // Preserve streaming bodies, redirect semantics, NextResponse cookies and
        // every existing header. Some Response instances have immutable headers.
        try { response.headers.set('X-CRM-Request-Id', requestId); } catch { /* no response cloning */ }
        record(response.status, 'response');
        return response;
    } catch (error) {
        record(null, 'exception');
        throw error; // preserve the existing error boundary; no invented result
    }
}

function extractSafeErrorCode(error: unknown): string | null {
    if (!error || typeof error !== 'object') return null;
    const candidate = error as { code?: unknown; name?: unknown };
    if (typeof candidate.code === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(candidate.code)) {
        return candidate.code;
    }
    if (typeof candidate.code === 'number' && Number.isInteger(candidate.code)) {
        return String(candidate.code);
    }
    if (typeof candidate.name === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(candidate.name)) {
        return candidate.name;
    }
    return null;
}

export function logOperationalError(operation: string, error?: unknown): void {
    try {
        const safeOperation = /^[A-Za-z0-9_.:-]{1,128}$/.test(operation) ? operation : 'unknown';
        const errorCode = extractSafeErrorCode(error);
        console.error(JSON.stringify({
            event: 'crm.error',
            version: 1,
            operation: safeOperation,
            errorCode,
        }));
    } catch { /* logging availability is not a business transaction */ }
}
