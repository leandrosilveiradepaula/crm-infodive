/** Server-side response metadata only. Never include requests, bodies, raw errors,
 * tenant/user identifiers, URLs, secrets or external provider payloads. */
export const operationalNames = [
    'health.readiness', 'mail.sync.read', 'mail.sync.contacts', 'mail.send',
    'mail.disconnect', 'mail.message', 'mail.page', 'assistant.summary',
    'assistant.ask', 'sales.alerts.read', 'sales.alerts.refresh', 'sales.reconcile',
    'proposal.draft.save', 'proposal.pdf.generate', 'proposal.sign', 'contract.pdf.read',
    'ai.deal-analysis', 'ai.lead-enrichment', 'ai.product-extraction', 'ai.model-list',
    'ai.company-extraction', 'ai.signature-extraction', 'ai.proposal-content', 'ai.hardware-specs',
    'ai.customer-import', 'activities.recommendations',
] as const;
export type OperationalName = typeof operationalNames[number];

export async function observeApi<T extends Response>(operation: OperationalName, handler: () => Promise<T>): Promise<T> {
    let requestId: string | undefined;
    let start: number | undefined;
    // Metadata availability must not prevent the business operation from running.
    try { requestId = crypto.randomUUID(); } catch { /* omit request metadata */ }
    try { start = performance.now(); } catch { /* omit timing metadata */ }
    function record(status: number | null, outcome: 'response' | 'exception') {
        if (requestId === undefined || start === undefined) return;
        // Telemetry must not turn a confirmed write into a failed response.
        try {
            let durationMs: number | undefined;
            try { durationMs = Math.max(0, Math.round(performance.now() - start)); }
            catch { /* retain the outcome even when the clock is unavailable */ }
            const event = JSON.stringify({ event: 'crm.api', version: 1, operation,
                requestId, status, outcome, durationMs });
            if (outcome === 'exception' || (status !== null && status >= 500)) console.error(event);
            else console.info(event);
        } catch { /* logging availability is not a business transaction */ }
    }
    try {
        const response = await handler();
        // Preserve streaming bodies, redirect semantics, NextResponse cookies and
        // every existing header. Some Response instances have immutable headers.
        try {
            if (requestId === undefined) response.headers.delete('X-CRM-Request-Id');
            else response.headers.set('X-CRM-Request-Id', requestId);
        } catch { /* no response cloning */ }
        record(response.status, 'response');
        return response;
    } catch (error) {
        record(null, 'exception');
        throw error; // preserve the existing error boundary; no invented result
    }
}
