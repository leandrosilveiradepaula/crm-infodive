import { describe, expect, it, vi } from 'vitest';
import { createProfileSelfService } from '../src/services/ProfileSelfService';
import type { Actor } from '../src/db/actor';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const actor = { userId: ID, organizationId: ORG, role: 'vendedor' } as unknown as Actor;

describe('administrative write contract', () => {
    it('never reports success when the profile write fails inside the transaction', async () => {
        const runWithActor = vi.fn(async () => {
            throw new Error('Perfil não encontrado ou alteração sem permissão.');
        });
        const service = createProfileSelfService({ runWithActor });
        await expect(service.updateMyProfile(actor, { full_name: 'QA' }))
            .rejects.toThrow('Perfil não encontrado ou alteração sem permissão.');
    });
});
