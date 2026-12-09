import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: vi.fn(), profile: vi.fn() }));
vi.mock('../src/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
vi.mock('../src/services/UserService', () => ({ UserService: { getUserProfile: mocks.profile } }));
import { handleSessionApi } from '../src/api/session';

describe('session permission list from current trusted profile', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.session.mockResolvedValue({ userId: 'synthetic-user', organizationId: 'synthetic-org' });
    });

    it.each([
        ['admin', 'audit:view', 'commissions:pay'],
        ['vendedor', 'deals:edit', 'products:edit'],
        ['operacoes', 'orders:edit', 'deals:edit'],
    ])('issues %s capabilities with no cache', async (role, allowed, denied) => {
        mocks.profile.mockResolvedValue({ success: true, data: { id: 'synthetic-user', role } });
        const response = await handleSessionApi();
        expect(response.status).toBe(200);
        expect(response.headers.get('Cache-Control')).toBe('private, no-store');
        const body = await response.json();
        expect(body.permissions).toContain(allowed);
        expect(body.permissions).not.toContain(denied);
        expect(mocks.profile).toHaveBeenCalledWith('synthetic-user', 'synthetic-org');
    });

    it.each(['manager', 'support', 'sales', undefined])('rejects a missing or retired role %s', async (role) => {
        mocks.profile.mockResolvedValue({ success: true, data: { role } });
        const response = await handleSessionApi();
        expect(response.status).toBe(401);
        expect(await response.json()).not.toHaveProperty('permissions');
    });

    it('reads role changes again on the next request and denies a revoked session', async () => {
        mocks.profile.mockResolvedValueOnce({ success: true, data: { role: 'admin' } })
            .mockResolvedValueOnce({ success: true, data: { role: 'vendedor' } });
        expect((await (await handleSessionApi()).json()).permissions).toContain('audit:view');
        expect((await (await handleSessionApi()).json()).permissions).not.toContain('audit:view');
        mocks.session.mockRejectedValue(new Error('Revoked synthetic session'));
        expect((await handleSessionApi()).status).toBe(401);
        expect(mocks.profile).toHaveBeenCalledTimes(2);
    });
});
