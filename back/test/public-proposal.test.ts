import { describe, expect, it, vi } from 'vitest';
import { createPublicProposalApi } from '../src/api/public-proposal';
import { createPublicProposalService } from '../src/services/PublicProposalService';
import { proposalDetail } from './fixtures/proposal';

const TOKEN = 'a'.repeat(43);
const DISTRIBUTOR = '55555555-5555-4555-8555-555555555555';
const OTHER_DISTRIBUTOR = '66666666-6666-4666-8666-666666666666';

function answer(options: { showBillingInfo?: boolean } = {}) {
    const { document } = proposalDetail();
    const [item] = document.items;
    return {
        outcome: 'ok',
        proposal: {
            number: document.number, version: 1, status: 'viewed', allow_signature: false, signed_at: null,
            expires_at: '2026-07-15T12:00:00+00:00', delivery_forecast: null, title: document.title,
            deal_title: document.deal_title, customer_name: document.customer_name, created_at: document.created_at,
            total: '2500.00', currency: 'BRL', logo: null, owner: { name: 'Synthetic seller', email: 'seller@example.invalid' },
            content: { ...document.content, config: { ...document.content.config,
                showBillingInfo: options.showBillingInfo ?? true,
                billingOverrides: {
                    [DISTRIBUTOR]: { selectedCnpj: '1', selectedBranchName: 'Used', paymentTerms: '30 days' },
                    [OTHER_DISTRIBUTOR]: { selectedCnpj: '2', selectedBranchName: 'Unused', paymentTerms: 'secret' },
                },
            } },
            items: [{ ...item, product_id: '77777777-7777-4777-8777-777777777777', distributor_id: DISTRIBUTOR, is_bid: true,
                sku: 'HIDDEN-SKU', show_sku_on_proposal: false, exchange_rate: '5.10', cost_cents: 999 }],
            distributors: [DISTRIBUTOR, OTHER_DISTRIBUTOR].map(id => ({
                id, name: id === DISTRIBUTOR ? 'Used distributor' : 'Unused distributor', cnpj: null, payment_terms: null,
                account_branches: [{ id, name: 'Internal branch', cnpj: null }],
            })),
            brand: { name: 'Synthetic brand', cnpj: '', primary_color: null, secondary_color: null },
        },
    };
}

const read = (result: unknown) => createPublicProposalService({ read: async () => result }).read(TOKEN);

describe('public proposal contract (Story 7.3)', () => {
    it('drops everything the contract does not name', async () => {
        const proposal = await read(answer());
        const body = JSON.stringify(proposal);
        expect(proposal.total_cents).toBe(250_000);
        expect(body).not.toMatch(/cost|margin|product_id|is_bid|account_branches/);
        expect(body).not.toContain('HIDDEN-SKU');
        expect(body).not.toContain('Unused');
        expect(body).not.toContain('secret');
        expect(proposal.items[0].exchange_rate).toBeNull();
        expect(proposal.distributors.map(distributor => distributor.name)).toEqual(['Used distributor']);
    });

    it('sends no billing data when the Proposal hides it', async () => {
        const proposal = await read(answer({ showBillingInfo: false }));
        expect(proposal.distributors).toEqual([]);
        expect(proposal.content.config.billingOverrides).toEqual({});
    });

    it('adds a logo URL and still answers when the bucket fails', async () => {
        const logo = { object_key: 'org/logo.png', content_type: 'image/png' };
        const result = { ...answer(), proposal: { ...answer().proposal, logo } };
        const withLogo = createPublicProposalService({ read: async () => result, logoUrl: async () => 'https://bucket.invalid/logo' });
        expect((await withLogo.read(TOKEN)).logo_url).toBe('https://bucket.invalid/logo');
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const failing = createPublicProposalService({ read: async () => result, logoUrl: async () => { throw new Error('down'); } });
        expect((await failing.read(TOKEN)).logo_url).toBeNull();
    });

    it('never reaches the database with a token in the wrong format', async () => {
        const database = vi.fn();
        const service = createPublicProposalService({ read: database });
        await expect(service.read('abcdef1234567890')).rejects.toMatchObject({ code: 'CRM_NOT_FOUND' });
        expect(database).not.toHaveBeenCalled();
    });

    it.each([
        [{ outcome: 'not_found' }, 404, 'CRM_NOT_FOUND', /inválido ou expirou/],
        [{ outcome: 'rate_limited' }, 429, 'CRM_RATE_LIMITED', /muitas vezes/],
    ])('answers %o with a clear message and private headers', async (result, status, code, message) => {
        const api = createPublicProposalApi(createPublicProposalService({ read: async () => result }));
        const response = await api.read(TOKEN);
        expect(response.status).toBe(status);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        expect(response.headers.get('Referrer-Policy')).toBe('no-referrer');
        const body = await response.json();
        expect(body).toMatchObject({ ok: false, error: { code } });
        expect(body.error.message).toMatch(message);
    });

    it('hides an unexpected failure and logs neither the token nor the cause', async () => {
        const log = vi.spyOn(console, 'error').mockImplementation(() => {});
        const api = createPublicProposalApi(createPublicProposalService({
            read: async () => { throw new Error(`connection failed for ${TOKEN} at internal-host`); },
        }));
        const response = await api.read(TOKEN);
        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain('internal-host');
        expect(JSON.stringify(log.mock.calls)).not.toContain(TOKEN);
        expect(JSON.stringify(log.mock.calls)).not.toContain('internal-host');
        log.mockRestore();
    });
});
