import { describe, expect, it, vi } from 'vitest';
import { createProposalPdfApi } from '../src/api/proposal-pdf';
import { CrmApiError } from '../src/contracts/api-rpc';
import type { ProposalDetail } from '../src/contracts/proposal-document';
import type { Actor } from '../src/db/actor';
import type { createProposalService } from '../src/services/ProposalService';
import { proposalDetail } from './fixtures/proposal';

const actor = { userId: 'user', organizationId: 'org', role: 'vendedor' } as unknown as Actor;
const request = (body: unknown) => new Request('http://localhost/api/proposals/generate-pdf', { method: 'POST', body: JSON.stringify(body) });

function api(get: () => Promise<ProposalDetail>) {
    const service = { get: vi.fn(get), logoSource: vi.fn(async () => null) };
    return { service, handle: createProposalPdfApi({ requestActor: async () => actor, service: service as unknown as ReturnType<typeof createProposalService> }) };
}

describe('Proposal PDF from the saved version (Story 7.1)', () => {
    it('renders the saved version of the requested Proposal', async () => {
        const detail = proposalDetail();
        const { service, handle } = api(async () => detail);
        const response = await handle(request({ proposal_id: detail.id, version: 1 }));
        expect(response.status).toBe(200);
        expect(response.headers.get('content-type')).toBe('application/pdf');
        expect(response.headers.get('content-disposition')).toContain('PROP-2026-0001-v1.pdf');
        expect(Buffer.from(await response.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
        expect(service.get).toHaveBeenCalledWith(actor, detail.id, 1);
    }, 30_000);

    it('refuses content sent by the client and passes the permission error through', async () => {
        const refused = api(async () => { throw new CrmApiError('CRM_FORBIDDEN'); });
        expect((await refused.handle(request({ proposal_id: proposalDetail().id, content: {} }))).status).toBe(400);
        const response = await refused.handle(request({ proposal_id: proposalDetail().id }));
        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
    });
});
