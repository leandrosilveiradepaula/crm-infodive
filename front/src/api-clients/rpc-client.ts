interface RpcEnvelope<T> {
    ok?: boolean;
    data?: T;
    error?: string;
}

export async function callDomainApi<T>(
    endpoint: string,
    op: string,
    args: unknown[] = [],
): Promise<T> {
    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ op, args }),
    });

    const payload = (await response.json().catch(() => ({}))) as RpcEnvelope<T>;
    if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || `Falha na requisição (${response.status})`);
    }
    return payload.data as T;
}

export async function callDomainFormApi<T>(
    endpoint: string,
    op: string,
    metaArgs: unknown[],
    formData: FormData,
): Promise<T> {
    const payloadForm = new FormData();
    payloadForm.set('__op', op);
    payloadForm.set('__args', JSON.stringify(metaArgs));
    for (const [key, value] of formData.entries()) {
        payloadForm.append(key, value);
    }

    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        body: payloadForm,
    });

    const payload = (await response.json().catch(() => ({}))) as RpcEnvelope<T>;
    if (!response.ok || payload.ok === false) {
        throw new Error(payload.error || `Falha no envio do formulário (${response.status})`);
    }
    return payload.data as T;
}
