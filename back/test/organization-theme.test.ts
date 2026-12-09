import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ client: vi.fn(), session: vi.fn() }));
vi.mock('../src/lib/supabase/admin', () => ({ createAdminClient: mocks.client }));
vi.mock('../src/lib/auth-server', () => ({ requireSessionContext: mocks.session }));
import { updateOrgTheme } from '../src/services/ThemeService';

describe('organization appearance compatibility', () => {
    it('rejects the unsupported global mode instead of rewriting organization settings or reporting success', async () => {
        await expect(updateOrgTheme('dark')).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        expect(mocks.client).not.toHaveBeenCalled();
        expect(mocks.session).not.toHaveBeenCalled();
    });
});
