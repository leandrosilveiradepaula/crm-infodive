import { CrmApiError, isRpcFailure, isRpcSuccess } from '@crm/back/contracts/api-rpc';

/** Components can inspect code while existing catch(error).message keeps working. */
export class RpcClientError extends CrmApiError {
    constructor(code: CrmApiError['code'], message?: string) {
        super(code, message);
        this.name = 'RpcClientError';
    }
}

async function readResponse<T>(response: Response): Promise<T> {
    let payload: unknown;
    try {
        payload = await response.json();
    } catch {
        throw new RpcClientError('CRM_INTERNAL');
    }
    if (isRpcFailure(payload)) throw new RpcClientError(payload.error.code, payload.error.message);
    if (!response.ok || !isRpcSuccess(payload)) throw new RpcClientError('CRM_INTERNAL');
    return payload.data as T;
}

async function send<T>(endpoint: string, init: RequestInit): Promise<T> {
    let response: Response;
    try {
        response = await fetch(endpoint, { ...init, method: 'POST', credentials: 'same-origin' });
    } catch {
        throw new RpcClientError('CRM_INTERNAL', 'Não foi possível conectar ao CRM. Tente novamente.');
    }
    return readResponse<T>(response);
}

export interface RpcRequestOptions { idempotencyKey?: string }

export function callDomainApi<T>(endpoint: string, op: string, args: unknown[] = [], options: RpcRequestOptions = {}): Promise<T> {
    return send<T>(endpoint, {
        headers: { 'Content-Type': 'application/json',
            ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}) },
        body: JSON.stringify({ op, args }),
    });
}

export function callDomainFormApi<T>(endpoint: string, op: string, metaArgs: unknown[], formData: FormData,
    options: RpcRequestOptions = {}): Promise<T> {
    const payloadForm = new FormData();
    payloadForm.set('__op', op);
    payloadForm.set('__args', JSON.stringify(metaArgs));
    for (const [key, value] of formData.entries()) {
        if (key !== '__op' && key !== '__args') payloadForm.append(key, value);
    }
    return send<T>(endpoint, { body: payloadForm,
        ...(options.idempotencyKey ? { headers: { 'Idempotency-Key': options.idempotencyKey } } : {}) });
}
