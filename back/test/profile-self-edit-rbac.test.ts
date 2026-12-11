import { describe, expect, it, vi } from 'vitest';
import { createProfileSelfService } from '../src/services/ProfileSelfService';
import type { Actor } from '../src/db/actor';

const USER = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = { userId: USER, organizationId: ORG, role: 'vendedor' } as unknown as Actor;

describe('self-service profile edits cannot escalate', () => {
    it.each([
        { role: 'admin' },
        { status: 'archived' },
        { email: 'someone@synthetic.invalid' },
        { organization_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
        { theme_preference: 'dark' },
        { full_name: 123 },
        {},
    ])('rejects %j before any transaction opens', async (body) => {
        const runWithActor = vi.fn();
        const service = createProfileSelfService({ runWithActor });
        await expect(service.updateMyProfile(actor, body)).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it('runs the allowlisted name and phone change in one transaction for the calling actor', async () => {
        const runWithActor = vi.fn().mockResolvedValue(undefined);
        const service = createProfileSelfService({ runWithActor });
        await expect(service.updateMyProfile(actor, { full_name: 'Example', phone: '+55 11 90000-0000' }))
            .resolves.toEqual({ success: true });
        expect(runWithActor).toHaveBeenCalledOnce();
        expect(runWithActor.mock.calls[0][0]).toBe(actor);
    });

    it('rejects an unsupported theme before any transaction opens', async () => {
        const runWithActor = vi.fn();
        const service = createProfileSelfService({ runWithActor });
        await expect(service.setThemePreference(actor, 'blue')).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        expect(runWithActor).not.toHaveBeenCalled();
    });
});
