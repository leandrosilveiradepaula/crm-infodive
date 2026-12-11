import { CrmApiError, type RpcEnvelope } from '../contracts/api-rpc';
import { SIGNATURE_REQUEST_MAX_BYTES } from '../contracts/proposal-signature';
import { logOperationalError } from '../lib/operational-telemetry';
import { createPublicProposalService } from '../services/PublicProposalService';
import { readTrustedClientIp } from '../services/RateLimitService';

/** The token is in the URL: no cache, no referrer and no indexing. */
const HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

async function answer<T>(operation: string, work: () => Promise<T>): Promise<Response> {
    try {
        const body: RpcEnvelope<T> = { ok: true, data: await work() };
        return Response.json(body, { headers: HEADERS });
    } catch (error) {
        if (!(error instanceof CrmApiError)) logOperationalError(operation, error);
        const failure = error instanceof CrmApiError ? error : new CrmApiError('CRM_INTERNAL');
        const body: RpcEnvelope<never> = { ok: false, error: { code: failure.code, message: failure.message } };
        return Response.json(body, { status: failure.status, headers: HEADERS });
    }
}

async function readJson(request: Request): Promise<unknown> {
    const tooLarge = () => new CrmApiError('CRM_VALIDATION', 'A imagem da assinatura é grande demais.');
    if (Number(request.headers.get('content-length')) > SIGNATURE_REQUEST_MAX_BYTES) throw tooLarge();
    const text = await request.text();
    if (Buffer.byteLength(text) > SIGNATURE_REQUEST_MAX_BYTES) throw tooLarge();
    try {
        return JSON.parse(text);
    } catch {
        throw new CrmApiError('CRM_VALIDATION');
    }
}

export function createPublicProposalApi(
    service: ReturnType<typeof createPublicProposalService> = createPublicProposalService(),
    env: Record<string, string | undefined> = process.env,
) {
    return {
        read: (token: string): Promise<Response> => answer('api.public_proposal.read', () => service.read(token)),
        sign: (request: Request, token: string): Promise<Response> => answer('api.public_proposal.sign', async () => {
            const input = await readJson(request);
            return service.sign(token, input, {
                ip: readTrustedClientIp(request, env.CRM_TRUSTED_PROXY === 'vercel' ? 'vercel' : 'none'),
                userAgent: request.headers.get('user-agent') ?? '',
            });
        }),
    };
}

export const publicProposalApi = createPublicProposalApi();
