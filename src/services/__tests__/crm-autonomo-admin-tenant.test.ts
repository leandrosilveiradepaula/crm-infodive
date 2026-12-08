import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAuditLogs } from '../../app/(dashboard)/settings/audit-actions';
import { defaultAuditFilters } from '../../lib/audit-history';

const mocks = vi.hoisted(() => ({ permission: vi.fn(), rpc: vi.fn() }));
vi.mock('@/lib/server-authorization', () => ({ requirePermission: mocks.permission }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ rpc: mocks.rpc }) }));

const organizationId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const userId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const cursorId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const query = {
    ...defaultAuditFilters,
    asOf: '2026-12-07T17:01:02.123450-03:00',
    before: { at: '2026-12-07T20:00:00.123456Z', id: cursorId },
};

function reply(asOf: string) {
    mocks.rpc.mockResolvedValue({
        data: { success: true, organization_id: organizationId, as_of: asOf, items: [], has_more: false },
        error: null,
    });
}

describe('audit pagination anchor receipt', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.permission.mockResolvedValue({ organizationId, userId });
    });

    it('accepts the same instant when PostgreSQL normalizes the offset and fractional digits', async () => {
        const asOf = '2026-12-07T20:01:02.12345+00:00';
        reply(asOf);

        await expect(getAuditLogs(query)).resolves.toEqual({ asOf, logs: [], next: null });
        expect(mocks.permission).toHaveBeenCalledWith('audit:view');
        expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_read_audit_history', {
            p_org: organizationId,
            p_actor: userId,
            p_period: query.period,
            p_category: query.category,
            p_search: query.search,
            p_as_of: query.asOf,
            p_before_at: query.before.at,
            p_before_id: cursorId,
        });
    });

    it('rejects a receipt with an anchor shifted by one microsecond', async () => {
        reply('2026-12-07T20:01:02.123451+00:00');

        await expect(getAuditLogs(query)).rejects.toThrow('Consulta de auditoria não confirmada.');
    });

    it('rejects a different millisecond even when the sub-millisecond digits match', async () => {
        reply('2026-12-07T20:01:02.124450+00:00');

        await expect(getAuditLogs(query)).rejects.toThrow('Consulta de auditoria não confirmada.');
    });
});
