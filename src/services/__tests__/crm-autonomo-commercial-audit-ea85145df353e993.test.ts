import { describe, expect, it, vi } from 'vitest';
import { createAdminClient } from '@/lib/supabase/admin';
import { ContactService } from '../ContactService';

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/string-utils', () => import('../../lib/string-utils'));

const actor = 'actor';
const org = 'organization';
const account = 'account-a';
const other = 'account-b';

function database(pages: unknown[][], failureAt?: number) {
    let page = 0;
    const query = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        order: vi.fn().mockReturnThis(),
        range: vi.fn().mockImplementation(() => {
            const index = page++;
            const result = index === failureAt
                ? { data: null, error: { message: 'synthetic failure' } }
                : { data: pages[index] ?? [], error: null };
            return { overrideTypes: () => Promise.resolve(result) };
        }),
    };
    const from = vi.fn().mockReturnValue(query);
    vi.mocked(createAdminClient).mockReturnValue({ from } as unknown as ReturnType<typeof createAdminClient>);
    return { from, query };
}

describe('contact account identity', () => {
    const standalone = { id: 'standalone', account_id: null, account: null };
    const linked = { id: 'linked', account_id: account, account: { id: account, name: 'A' } };
    const orphan = { id: 'orphan', account_id: account, account: null };
    const mismatch = { id: 'mismatch', account_id: account, account: { id: other, name: 'B' } };
    const missingId = { id: 'missing-id', account_id: account, account: { name: 'A' } };
    const inconsistentStandalone = { id: 'inconsistent', account_id: null, account: { id: account, name: 'A' } };

    it.each(['contacts', 'options'] as const)(
        'keeps standalone and valid links but excludes orphans and inconsistent joins in %s',
        async method => {
            const { from, query } = database([[standalone, orphan, mismatch], [linked, missingId, inconsistentStandalone]]);
            const result = method === 'contacts'
                ? await ContactService.getContacts(actor, org)
                : await ContactService.getAccountContacts(actor, org);
            expect(result).toEqual(method === 'contacts' ? { contacts: [standalone, linked], error: null } : [standalone, linked]);
            expect(from).toHaveBeenCalledWith('account_contacts');
            expect(query.select.mock.calls[0][0]).toContain('account:accounts!account_contacts_account_id_fkey(id, name)');
            expect(query.eq.mock.calls).toEqual([['organization_id', org], ['account.organization_id', org]]);
            expect(query.order.mock.calls).toEqual([['name'], ['id']]);
            expect(query.range.mock.calls).toEqual([[0, 499], [3, 502], [6, 505]]);
        },
    );

    it('excludes rows outside the requested account even when their joined IDs agree', async () => {
        const otherLinked = { id: 'other', account_id: other, account: { id: other, name: 'B' } };
        const { query } = database([[otherLinked, standalone, mismatch, orphan], [linked]]);
        await expect(ContactService.getAccountContacts(actor, org, account)).resolves.toEqual([linked]);
        expect(query.eq.mock.calls).toEqual([
            ['organization_id', org], ['account.organization_id', org], ['account_id', account],
        ]);
        expect(query.range.mock.calls).toEqual([[0, 499], [4, 503], [5, 504]]);
    });

    it('does not return partial results if a later page fails', async () => {
        database([[linked]], 1);
        await expect(ContactService.getContacts(actor, org)).resolves.toEqual({
            contacts: [], error: 'Não foi possível carregar os contatos.',
        });
        database([[linked]], 1);
        await expect(ContactService.getAccountContacts(actor, org, account))
            .rejects.toThrow('Não foi possível carregar os contatos da empresa.');
    });
});
