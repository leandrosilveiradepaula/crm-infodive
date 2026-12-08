import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '../../app/api/sales/reconcile/route';

const mock = vi.hoisted(() => ({
    permission: vi.fn(),
    from: vi.fn(),
    fetch: vi.fn(),
}));

vi.mock('@/lib/server-authorization', () => ({ requirePermission: mock.permission }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: mock.from }) }));

const organizationId = '00000000-0000-4000-8000-000000000001';
const installmentId = '00000000-0000-4000-8000-000000000002';
const statementText = 'Entrada sintética 100,00';
const suggestion = {
    installment_id: installmentId,
    statement_entry: statementText,
    confidence: 0.9,
    reason: 'Valor correspondente',
};
const request = () => new NextRequest('http://localhost/api/sales/reconcile', {
    method: 'POST',
    body: JSON.stringify({ statementText }),
});
const candidate = (parts: unknown[], finishReason = 'STOP') => ({ finishReason, content: { parts } });

function setInstallments(data: unknown[]) {
    const query = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue({ data, count: data.length, error: null }),
    };
    mock.from.mockReturnValue(query);
}

describe('reconciliation provider response boundary', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.stubGlobal('fetch', mock.fetch);
        vi.stubEnv('CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION', 'true');
        vi.stubEnv('GEMINI_API_KEY', 'synthetic-fixture');
        vi.spyOn(console, 'info').mockImplementation(() => {});
        vi.spyOn(console, 'error').mockImplementation(() => {});
        mock.permission.mockResolvedValue({ organizationId });
        setInstallments([{ id: installmentId, sales_order: { organization_id: organizationId } }]);
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
        vi.unstubAllGlobals();
    });

    it.each([
        { scenario: 'truncated', candidates: [candidate([{ text: '{"matches":[]}' }], 'MAX_TOKENS')] },
        { scenario: 'blocked', candidates: [candidate([{ text: '{"matches":[]}' }], 'SAFETY')] },
        { scenario: 'multiple candidates', candidates: [candidate([{ text: '{"matches":[]}' }]), candidate([{ text: '{"matches":[]}' }])] },
        { scenario: 'thought-only', candidates: [candidate([{ text: '{"matches":[]}', thought: true }])] },
    ])('reports $scenario provider output as a correlated failure', async ({ candidates }) => {
        mock.fetch.mockResolvedValueOnce(Response.json({ candidates }));
        const response = await POST(request());

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ success: false, error: 'Erro ao reconciliar vendas' });
        expect(mock.fetch).toHaveBeenCalledTimes(1);
        const requestId = response.headers.get('X-CRM-Request-Id');
        expect(requestId).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + requestId + '"'));
        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(statementText);
    });

    it('combines answer parts and ignores thought text before validating suggestions', async () => {
        mock.fetch.mockResolvedValueOnce(Response.json({
            candidates: [candidate([
                { text: '{"matches":[]}', thought: true },
                { text: '{"matches":[' },
                { text: JSON.stringify(suggestion) + ']}' },
            ])],
        }));

        const response = await POST(request());

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true, data: { matches: [suggestion] } });
        expect(mock.fetch).toHaveBeenCalledTimes(1);
    });

    it('cancels an oversized streamed provider reply even without Content-Length', async () => {
        const cancel = vi.fn();
        const largeReply = JSON.stringify({
            candidates: [candidate([{ text: '{"matches":[]}' }])],
            padding: 'x'.repeat(1_000_000),
        });
        const upstream = new Response(new ReadableStream({
            start(controller) {
                controller.enqueue(new TextEncoder().encode(largeReply));
            },
            cancel,
        }));
        expect(upstream.headers.get('content-length')).toBeNull();
        mock.fetch.mockResolvedValueOnce(upstream);

        const response = await POST(request());

        expect(response.status).toBe(500);
        expect(await response.json()).toMatchObject({ success: false });
        expect(cancel).toHaveBeenCalledTimes(1);
        expect(mock.fetch).toHaveBeenCalledTimes(1);
    });

    it('returns the existing local empty result without invoking the provider', async () => {
        setInstallments([]);

        const response = await POST(request());

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true, data: { matches: [] } });
        expect(mock.fetch).not.toHaveBeenCalled();
    });

    it('rejects a suggestion object nested inside an unexpected top-level array', async () => {
        mock.fetch.mockResolvedValueOnce(Response.json({
            candidates: [candidate([{ text: JSON.stringify([{ matches: [suggestion] }]) }])],
        }));

        const response = await POST(request());

        expect(response.status).toBe(422);
        expect(await response.json()).toEqual({
            success: false, error: 'Resposta da conciliação inválida. Revise manualmente.',
        });
        expect(mock.fetch).toHaveBeenCalledTimes(1);
    });

    it('accepts a complete Markdown JSON block containing valid suggestions', async () => {
        const text = ['```json', JSON.stringify({ matches: [suggestion] }), '```'].join('\n');
        mock.fetch.mockResolvedValueOnce(Response.json({ candidates: [candidate([{ text }])] }));

        const response = await POST(request());

        expect(response.status).toBe(200);
        expect(await response.json()).toEqual({ success: true, data: { matches: [suggestion] } });
    });

    it('returns a correlated, sanitized failure for an upstream HTTP error', async () => {
        mock.fetch.mockResolvedValueOnce(new Response('synthetic provider diagnostic', { status: 429 }));

        const response = await POST(request());
        const requestId = response.headers.get('X-CRM-Request-Id');

        expect(response.status).toBe(500);
        expect(await response.json()).toEqual({ success: false, error: 'Erro ao reconciliar vendas' });
        expect(requestId).toBeTruthy();
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining('"requestId":"' + requestId + '"'));
        expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('synthetic provider diagnostic');
        expect(mock.fetch).toHaveBeenCalledTimes(1);
    });
});
