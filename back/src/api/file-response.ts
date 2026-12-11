/** Routes that answer with a generated file; errors keep the CRM_* envelope. */
import { CrmApiError } from '../contracts/api-rpc';
import { logOperationalError } from '../lib/operational-telemetry';

function failure(error: CrmApiError) {
    return Response.json({ ok: false, error: { code: error.code, message: error.message } }, { status: error.status });
}

export function fileResponse(bytes: Buffer, contentType: string, fileName: string): Response {
    return new Response(new Uint8Array(bytes), { status: 200, headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${fileName}"`,
    } });
}

export async function handleFileRequest(operation: string, work: () => Promise<Response>): Promise<Response> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof CrmApiError) return failure(error);
        logOperationalError(operation, error);
        return failure(new CrmApiError('CRM_INTERNAL', 'Não foi possível gerar o arquivo.'));
    }
}
