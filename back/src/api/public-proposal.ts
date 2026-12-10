import { CrmApiError, type RpcEnvelope } from '../contracts/api-rpc';
import type { PublicProposal } from '../contracts/public-proposal';
import { logOperationalError } from '../lib/operational-telemetry';
import { createPublicProposalService } from '../services/PublicProposalService';

/** The token is in the URL: no cache, no referrer and no indexing. */
const HEADERS = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' };

export function createPublicProposalApi(service: ReturnType<typeof createPublicProposalService> = createPublicProposalService()) {
    return {
        async read(token: string): Promise<Response> {
            try {
                const body: RpcEnvelope<PublicProposal> = { ok: true, data: await service.read(token) };
                return Response.json(body, { headers: HEADERS });
            } catch (error) {
                if (!(error instanceof CrmApiError)) logOperationalError('api.public_proposal.read', error);
                const failure = error instanceof CrmApiError ? error : new CrmApiError('CRM_INTERNAL');
                const body: RpcEnvelope<never> = { ok: false, error: { code: failure.code, message: failure.message } };
                return Response.json(body, { status: failure.status, headers: HEADERS });
            }
        },
    };
}

export const publicProposalApi = createPublicProposalApi();
