import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmApiError } from '../src/contracts/api-rpc';
import { roleAllowsPermission } from '../src/domain/permission-matrix';

const mocks = vi.hoisted(() => ({ permission: vi.fn(), db: vi.fn() }));
vi.mock('../src/lib/server-authorization', () => ({ requirePermission: mocks.permission }));
vi.mock('../src/lib/supabase/admin', () => ({ createAdminClient: mocks.db }));
import { getPriceLists, getPriceListItems, getSupplierCostReferences } from '../src/services/PriceListService';
import { handlePriceListsApi } from '../src/api/price-lists';

describe('cost-history read permissions', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.permission.mockImplementation(async (permission) => {
            if (!roleAllowsPermission('support', permission)) throw new CrmApiError('CRM_FORBIDDEN');
        });
    });

    it.each([
        ['getPriceLists', () => getPriceLists()],
        ['getPriceListItems', () => getPriceListItems('11111111-1111-4111-8111-111111111111')],
        ['getSupplierCostReferences', () => getSupplierCostReferences('11111111-1111-4111-8111-111111111111')],
    ] as const)('denies a retired role before any read: %s', async (_name, read) => {
        await expect(read()).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(mocks.permission).toHaveBeenCalledWith('costs:read');
        expect(mocks.db).not.toHaveBeenCalled();
    });

    it('preserves CRM_FORBIDDEN in the RPC envelope', async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const response = await handlePriceListsApi(new Request('http://localhost/api/crm/price-lists', {
                method: 'POST', headers: { Origin: 'http://localhost', 'Content-Type': 'application/json' },
                body: JSON.stringify({ op: 'getPriceLists', args: [] }),
            }));
            expect(response.status).toBe(403);
            expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
