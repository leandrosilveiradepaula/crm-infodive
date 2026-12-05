import { logOperationalError } from '../lib/operational-telemetry';

export type DomainRpcHandler = (...args: never[]) => Promise<unknown>;

export type DomainRpcRegistry = Record<string, DomainRpcHandler>;

interface JsonRpcPayload {
    op?: unknown;
    args?: unknown;
}

function classifyErrorStatus(error: unknown): { status: number; message: string } {
    if (error && typeof error === 'object') {
        const maybeStatus = (error as { status?: unknown }).status;
        const maybeMessage = (error as { message?: unknown }).message;
        const message = typeof maybeMessage === 'string' && maybeMessage.trim()
            ? maybeMessage
            : 'Erro interno ao processar a solicitação.';

        if (typeof maybeStatus === 'number' && maybeStatus >= 400 && maybeStatus < 600) {
            return { status: maybeStatus, message };
        }
        if (/^(Unauthorized|Não autenticado|Sessão|Authentication required)/i.test(message)) {
            return { status: 401, message };
        }
        if (/^(Forbidden|Acesso negado|Sem permissão|Permissão)/i.test(message)) {
            return { status: 403, message };
        }
        return { status: 400, message };
    }
    return { status: 500, message: 'Erro interno ao processar a solicitação.' };
}

export function createDomainRpcHandler(domain: string, registry: DomainRpcRegistry) {
    return async function handleDomainRpcRequest(request: Request): Promise<Response> {
        if (request.method !== 'POST') {
            return Response.json(
                { ok: false, error: 'Method not allowed' },
                { status: 405, headers: { 'Cache-Control': 'private, no-store' } },
            );
        }

        let op = '';
        let args: unknown[] = [];

        try {
            const contentType = request.headers.get('content-type') || '';
            if (contentType.includes('multipart/form-data')) {
                const incoming = await request.formData();
                const rawOp = incoming.get('__op');
                op = typeof rawOp === 'string' ? rawOp : '';
                const rawArgs = incoming.get('__args');
                let metaArgs: unknown[] = [];
                if (typeof rawArgs === 'string' && rawArgs.length > 0) {
                    const parsed = JSON.parse(rawArgs);
                    if (Array.isArray(parsed)) metaArgs = parsed;
                }
                const cleanForm = new FormData();
                for (const [key, value] of incoming.entries()) {
                    if (key === '__op' || key === '__args') continue;
                    cleanForm.append(key, value);
                }
                args = [...metaArgs, cleanForm];
            } else {
                const body = (await request.json()) as JsonRpcPayload;
                op = typeof body?.op === 'string' ? body.op : '';
                args = Array.isArray(body?.args) ? body.args : [];
            }
        } catch {
            return Response.json(
                { ok: false, error: 'Payload inválido.' },
                { status: 400, headers: { 'Cache-Control': 'private, no-store' } },
            );
        }

        if (!op || !Object.prototype.hasOwnProperty.call(registry, op)) {
            return Response.json(
                { ok: false, error: 'Operação não suportada.' },
                { status: 404, headers: { 'Cache-Control': 'private, no-store' } },
            );
        }

        try {
            const fn = registry[op] as (...params: unknown[]) => Promise<unknown>;
            const data = await fn(...args);
            return Response.json(
                { ok: true, data: data === undefined ? null : data },
                { status: 200, headers: { 'Cache-Control': 'private, no-store' } },
            );
        } catch (error) {
            logOperationalError(`api.${domain}.${op}`, error);
            const { status, message } = classifyErrorStatus(error);
            return Response.json(
                { ok: false, error: message },
                { status, headers: { 'Cache-Control': 'private, no-store' } },
            );
        }
    };
}
