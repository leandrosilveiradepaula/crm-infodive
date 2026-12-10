import { describe, expect, it, vi } from 'vitest';
import { createPriceListService } from '../src/services/PriceListService';
import { createPriceListsApi } from '../src/api/price-lists';
import type { Actor } from '../src/db/actor';
import type { PriceListInput } from '../src/contracts/price-list-import';

const invalid = { userId: '11111111-1111-4111-8111-111111111111', organizationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', role: 'support' } as unknown as Actor;
describe('cost-history permissions on the new actor boundary', () => {
    it.each(['vendedor', 'operacoes'])('rejects preview and confirmation for %s before opening a transaction', async role => {
        const run = vi.fn();
        const service = createPriceListService({ runWithActor: run });
        const actor = { ...invalid, role } as Actor;
        const input: PriceListInput = { name: 'Lista', manufacturer: 'Marca', fileName: 'lista.csv', currency: 'BRL',
            allowNew: true, rows: [{ sku: 'SYNTHETIC-1', name: 'Produto', category: 'Hardware', amount: '1.00' }] };
        await expect(service.preview(actor, input)).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.confirm(actor, input, [])).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(run).not.toHaveBeenCalled();
    });
    it('rejects an unknown role before opening a transaction for every read', async () => {
        const run = vi.fn();
        const service = createPriceListService({ runWithActor: run });
        for (const call of [() => service.list(invalid), () => service.items(invalid, invalid.userId), () => service.references(invalid, invalid.userId)])
            await expect(call()).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(run).not.toHaveBeenCalled();
    });
    it('preserves CRM_FORBIDDEN in the RPC envelope', async () => {
        const handler = createPriceListsApi({ requestActor: async () => invalid });
        const response = await handler(new Request('http://localhost/api/crm/price-lists', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ op: 'getPriceLists', args: [] }),
        }));
        expect(response.status).toBe(403);
        expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
    });
});
