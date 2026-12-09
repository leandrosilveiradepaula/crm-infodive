import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
    rpc: vi.fn(),
    requireSessionContext: vi.fn(),
}));

vi.mock('../src/lib/supabase/admin', () => ({
    createAdminClient: () => ({
        rpc: mocks.rpc,
    }),
}));

vi.mock('../src/lib/auth-server', () => ({
    requireSessionContext: mocks.requireSessionContext,
}));

import {
    MAX_ACCOUNT_IMPORT_ROWS,
    applyCustomerMapping,
    detectCustomerColumns,
    findCustomerHeaderRow,
    validateAccountImportRow,
} from '../src/contracts/customer-import';
import { AccountService } from '../src/services/AccountService';
import { bulkCreateAccounts } from '../src/api/customers';

const SESSION_USER_ID = '11111111-1111-4111-8111-111111111111';
const SESSION_ORG_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FOREIGN_ORG_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ACCOUNT_ID_1 = '22222222-2222-4222-8222-222222222222';
const ACCOUNT_ID_2 = '33333333-3333-4333-8333-333333333333';
const REVISION_1 = '44444444-4444-4444-8444-444444444444';
const REVISION_2 = '55555555-5555-4555-8555-555555555555';

describe('customer-import contract (manual column mapping)', () => {
    it('detects common Portuguese and English headers and maps rows with contacts', () => {
        const rawRows = [
            ['Relatório de Contas'],
            ['Razão Social', 'CNPJ', 'Cidade', 'UF', 'Nome do Contato', 'E-mail', 'Celular'],
            ['Empresa Alpha LTDA', '12.345.678/0001-99', 'Curitiba', 'pr', 'Ana Souza', 'ana@alpha.test', '41999990000'],
            ['', '', '', '', '', '', ''],
        ];

        const { headerRow, index } = findCustomerHeaderRow(rawRows);
        expect(index).toBe(1);
        expect(headerRow).toEqual([
            'Razão Social',
            'CNPJ',
            'Cidade',
            'UF',
            'Nome do Contato',
            'E-mail',
            'Celular',
        ]);

        const detected = detectCustomerColumns(headerRow);
        expect(detected.name).toBe('Razão Social');
        expect(detected.cnpj).toBe('CNPJ');
        expect(detected.city).toBe('Cidade');
        expect(detected.state).toBe('UF');
        expect(detected.contact_name).toBe('Nome do Contato');
        expect(detected.contact_email).toBe('E-mail');
        expect(detected.contact_mobile).toBe('Celular');

        const mapped = applyCustomerMapping(rawRows.slice(index + 1), detected, headerRow);
        expect(mapped).toEqual([
            {
                name: 'Empresa Alpha LTDA',
                cnpj: '12.345.678/0001-99',
                relationship_type: 'Cliente',
                city: 'Curitiba',
                state: 'PR',
                contacts: [
                    {
                        name: 'Ana Souza',
                        email: 'ana@alpha.test',
                        mobile_phone: '41999990000',
                        is_primary: true,
                    },
                ],
            },
        ]);
    });

    it('supports manual override of column mapping for arbitrary column names', () => {
        const headers = ['Coluna X', 'Coluna Y', 'Coluna Z'];
        const rows = [['Beta Sistemas SA', '98.765.432/0001-11', 'SP']];

        const mapped = applyCustomerMapping(
            rows,
            { name: 'Coluna X', cnpj: 'Coluna Y', state: 'Coluna Z' },
            headers,
        );
        expect(mapped).toEqual([
            {
                name: 'Beta Sistemas SA',
                cnpj: '98.765.432/0001-11',
                relationship_type: 'Cliente',
                state: 'SP',
            },
        ]);
    });

    it('validates individual rows and returns specific reasons for invalid data', () => {
        expect(validateAccountImportRow({ name: '' })).toEqual({
            valid: false,
            reason: 'Razão social / nome é obrigatório.',
        });
        expect(validateAccountImportRow({ name: 'Alpha', cnpj: '12345' })).toEqual({
            valid: false,
            reason: 'CNPJ/CPF inválido (informe 11 ou 14 dígitos).',
        });
        expect(validateAccountImportRow({ name: 'Alpha', state: 'PARANA' })).toEqual({
            valid: false,
            reason: 'UF inválida (informe a sigla com 2 letras).',
        });
        expect(
            validateAccountImportRow({
                name: 'Alpha',
                contacts: [{ name: 'Ana', email: 'invalido' }],
            }),
        ).toEqual({
            valid: false,
            reason: 'E-mail de contato inválido.',
        });
        expect(
            validateAccountImportRow({ name: 'Alpha', cnpj: '12.345.678/0001-99', state: 'PR' }).valid,
        ).toBe(true);
    });
});

describe('AccountService.bulkCreateAccounts & customers API (FR-6)', () => {
    beforeEach(() => {
        vi.resetAllMocks();
        mocks.requireSessionContext.mockResolvedValue({
            userId: SESSION_USER_ID,
            organizationId: SESSION_ORG_ID,
        });
    });

    it('rejects batches exceeding 1,000 rows without calling the database', async () => {
        const oversized = Array.from({ length: MAX_ACCOUNT_IMPORT_ROWS + 1 }, (_, i) => ({
            name: `Empresa Sintética ${i + 1}`,
        }));

        await expect(
            AccountService.bulkCreateAccounts(SESSION_USER_ID, SESSION_ORG_ID, oversized),
        ).rejects.toThrow('A importação permite no máximo 1000 contas por arquivo.');
        expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it('rejects empty batches without calling the database', async () => {
        await expect(
            AccountService.bulkCreateAccounts(SESSION_USER_ID, SESSION_ORG_ID, []),
        ).rejects.toThrow('Lote de empresas inválido.');
        expect(mocks.rpc).not.toHaveBeenCalled();
    });

    it('reports invalid rows with line number and reason while persisting valid rows', async () => {
        mocks.rpc
            .mockResolvedValueOnce({
                data: {
                    success: true,
                    id: ACCOUNT_ID_1,
                    created: true,
                    account: {
                        id: ACCOUNT_ID_1,
                        organization_id: SESSION_ORG_ID,
                        aggregate_revision: REVISION_1,
                        name: 'Alpha Sistemas',
                    },
                },
                error: null,
            })
            .mockResolvedValueOnce({
                data: {
                    success: true,
                    id: ACCOUNT_ID_2,
                    created: false,
                    account: {
                        id: ACCOUNT_ID_2,
                        organization_id: SESSION_ORG_ID,
                        aggregate_revision: REVISION_2,
                        name: 'Gamma Redes',
                    },
                },
                error: null,
            });

        const result = await AccountService.bulkCreateAccounts(SESSION_USER_ID, SESSION_ORG_ID, [
            { name: 'Alpha Sistemas', cnpj: '12.345.678/0001-99' },
            { name: '', cnpj: '12.345.678/0001-99' },
            { name: 'Beta Inválida', cnpj: '123' },
            { name: 'Gamma Redes', cnpj: '98.765.432/0001-11' },
        ]);

        expect(result).toEqual({
            created: 1,
            updated: 1,
            failed: 2,
            errors: [
                'Linha 2: Razão social / nome é obrigatório.',
                'Linha 3: CNPJ/CPF inválido (informe 11 ou 14 dígitos).',
            ],
        });
        expect(mocks.rpc).toHaveBeenCalledTimes(2);
    });

    it('ignores organization_id sent in the payload and always scopes persistence to the session organization', async () => {
        mocks.rpc.mockResolvedValueOnce({
            data: {
                success: true,
                id: ACCOUNT_ID_1,
                created: true,
                account: {
                    id: ACCOUNT_ID_1,
                    organization_id: SESSION_ORG_ID,
                    aggregate_revision: REVISION_1,
                    name: 'Conta Segura',
                },
            },
            error: null,
        });

        const result = await bulkCreateAccounts([
            {
                name: 'Conta Segura',
                cnpj: '12.345.678/0001-99',
                organization_id: FOREIGN_ORG_ID,
            },
        ]);

        expect(result).toEqual({ created: 1, updated: 0, failed: 0, errors: [] });
        expect(mocks.rpc).toHaveBeenCalledTimes(1);
        const [rpcName, rpcArgs] = mocks.rpc.mock.calls[0] as [string, Record<string, unknown>];
        expect(rpcName).toBe('crm_save_account_revisioned');
        expect(rpcArgs.p_org).toBe(SESSION_ORG_ID);
        expect(rpcArgs.p_actor).toBe(SESSION_USER_ID);
        expect(rpcArgs.p_account).not.toHaveProperty('organization_id');
    });
});
