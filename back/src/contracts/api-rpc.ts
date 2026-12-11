import { z } from 'zod';

/** Single source for public API codes, HTTP status and default pt-BR messages. */
export const CRM_ERRORS = {
    CRM_VALIDATION: { status: 400, message: 'Dados inválidos. Confira os campos enviados.' },
    CRM_UNAUTHENTICATED: { status: 401, message: 'Sessão inválida. Entre novamente.' },
    CRM_FORBIDDEN: { status: 403, message: 'Sem permissão para esta operação.' },
    CRM_FORBIDDEN_ORIGIN: { status: 403, message: 'Origem da solicitação não permitida.' },
    CRM_NOT_FOUND: { status: 404, message: 'Operação ou registro não encontrado.' },
    CRM_METHOD_NOT_ALLOWED: { status: 405, message: 'Método não permitido.' },
    CRM_CONFLICT: { status: 409, message: 'Os dados foram alterados. Atualize e tente novamente.' },
    CRM_INVALID_STATE: { status: 409, message: 'A situação atual do registro não permite esta operação.' },
    CRM_RATE_LIMITED: { status: 429, message: 'Limite de solicitações atingido. Tente novamente mais tarde.' },
    CRM_INTERNAL: { status: 500, message: 'Erro interno ao processar a solicitação.' },
    CRM_MAIL_NOT_CONNECTED: { status: 409, message: 'Reconecte sua conta Office 365.' },
    CRM_MAIL_SEND_UNCONFIRMED: { status: 409, message: 'A Microsoft não confirmou o envio. Confira a pasta Enviados antes de tentar novamente.' },
    CRM_MAIL_UNAVAILABLE: { status: 502, message: 'Não foi possível falar com a Microsoft. Tente novamente.' },
} as const;

export type CrmErrorCode = keyof typeof CRM_ERRORS;
export type RpcEnvelope<T> = { ok: true; data: T } | { ok: false; error: { code: CrmErrorCode; message: string } };

export class CrmApiError extends Error {
    readonly code: CrmErrorCode;

    constructor(code: CrmErrorCode, message: string = CRM_ERRORS[code].message) {
        super(message);
        this.name = 'CrmApiError';
        this.code = code;
    }

    get status(): number { return CRM_ERRORS[this.code].status; }
}

export function isCrmErrorCode(code: unknown): code is CrmErrorCode {
    return typeof code === 'string' && Object.hasOwn(CRM_ERRORS, code);
}

/** Argument schemas of ported operations also live in contracts/, using strict
 * objects/tuples. The transport rejects extra fields before any operation runs. */
export const rpcPayloadSchema = z.strictObject({
    op: z.string().min(1),
    args: z.array(z.unknown()).default([]),
});

export function isRpcFailure(value: unknown): value is Extract<RpcEnvelope<unknown>, { ok: false }> {
    if (!value || typeof value !== 'object' || !('ok' in value) || value.ok !== false
        || !('error' in value) || !value.error || typeof value.error !== 'object') return false;
    return 'code' in value.error && isCrmErrorCode(value.error.code)
        && 'message' in value.error && typeof value.error.message === 'string' && value.error.message.trim().length > 0;
}

export function isRpcSuccess(value: unknown): value is Extract<RpcEnvelope<unknown>, { ok: true }> {
    return !!value && typeof value === 'object' && 'ok' in value && value.ok === true && Object.hasOwn(value, 'data');
}
