import { describe, expect, it, vi } from 'vitest';
import { createCustomersApi } from '../src/api/customers';
import {
    MAX_ACCOUNT_IMPORT_ROWS,
    applyCustomerMapping,
    detectCustomerColumns,
    findCustomerHeaderRow,
} from '../src/contracts/customer-import';
import type { Actor } from '../src/db/actor';
import { mergeImportedAccount, prepareAccountImportRow } from '../src/domain/account-import';
import { createAccountsService } from '../src/services/AccountService';

const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VALID_CNPJ = '11.222.333/0001-81';

function actorWithRole(role: Actor['role']) {
    return { userId: ID, organizationId: ID, role } as Actor;
}

function prepared(row: Parameters<typeof prepareAccountImportRow>[0]) {
    const result = prepareAccountImportRow(row);
    if (!result.ok) throw new Error(result.reason);
    return result.value;
}

describe('customer-import contract (manual column mapping)', () => {
    it('detects common Portuguese and English headers and maps rows with contacts', () => {
        const rawRows = [
            ['Relatório de Contas'],
            ['Razão Social', 'CNPJ', 'Cidade', 'UF', 'Nome do Contato', 'E-mail', 'Celular'],
            ['Empresa Alpha LTDA', VALID_CNPJ, 'Curitiba', 'pr', 'Ana Souza', 'ana@alpha.test', '41999990000'],
            ['', '', '', '', '', '', ''],
        ];

        const { headerRow, index } = findCustomerHeaderRow(rawRows);
        expect(index).toBe(1);

        const detected = detectCustomerColumns(headerRow);
        expect(detected).toMatchObject({
            name: 'Razão Social', cnpj: 'CNPJ', city: 'Cidade', state: 'UF',
            contact_name: 'Nome do Contato', contact_email: 'E-mail', contact_mobile: 'Celular',
        });

        expect(applyCustomerMapping(rawRows.slice(index + 1), detected, headerRow)).toEqual([
            {
                name: 'Empresa Alpha LTDA',
                cnpj: VALID_CNPJ,
                city: 'Curitiba',
                state: 'PR',
                contacts: [{ name: 'Ana Souza', email: 'ana@alpha.test', mobile_phone: '41999990000' }],
            },
        ]);
    });

    it('sends only the mapped and filled columns, so an update does not overwrite the rest', () => {
        const mapped = applyCustomerMapping(
            [['Beta Sistemas SA', VALID_CNPJ, '']],
            { name: 'Coluna X', cnpj: 'Coluna Y', state: 'Coluna Z' },
            ['Coluna X', 'Coluna Y', 'Coluna Z'],
        );
        expect(mapped).toEqual([{ name: 'Beta Sistemas SA', cnpj: VALID_CNPJ }]);
    });
});

describe('account import row rules', () => {
    it.each([
        [{ name: '  ', cnpj: VALID_CNPJ }, 'Razão social / nome é obrigatório.'],
        [{ name: 'Alpha' }, 'CNPJ é obrigatório na importação.'],
        [{ name: 'Alpha', cnpj: '12345' }, 'CNPJ inválido. Informe um CNPJ com 14 dígitos válidos.'],
        [{ name: 'Alpha', cnpj: '11.222.333/0001-00' }, 'CNPJ inválido. Confira os dígitos verificadores.'],
        [{ name: 'Alpha', cnpj: VALID_CNPJ, state: 'XX' }, 'UF inválida.'],
        [{ name: 'Alpha', cnpj: VALID_CNPJ, relationship_type: 'Amigo' },
            'Relacionamento inválido. Use Cliente, Parceiro, Fornecedor, Distribuidor, Fabricante ou Outro.'],
        [{ name: 'Alpha', cnpj: VALID_CNPJ, contacts: [{ name: 'Ana', email: 'invalido' }] }, 'E-mail de contato inválido.'],
        [{ name: 'Alpha', cnpj: VALID_CNPJ, city: 'x'.repeat(300) }, 'Cidade: valor inválido ou longo demais.'],
    ])('rejects %o with the reason', (row, reason) => {
        const result = prepareAccountImportRow(row);
        expect(result).toMatchObject({ ok: false });
        expect(result.ok ? '' : result.reason).toContain(reason.replace(/\.$/, ''));
    });

    it('rejects a CPF, because Accounts only accept CNPJ', () => {
        expect(prepareAccountImportRow({ name: 'Pessoa Sintética', cnpj: '123.456.789-09' })).toEqual({
            ok: false,
            reason: 'CPF não é aceito na importação. Informe um CNPJ com 14 dígitos.',
        });
    });

    it('normalizes the row with the same rules as the manual form', () => {
        const row = prepared({
            name: ' Alpha ', cnpj: '11222333000181', zip: '01310100', state: 'sp', relationship_type: 'fabricante',
            contacts: [{ name: 'Ana', email: 'ANA@ALPHA.TEST', mobile_phone: '11987654321' }],
        });
        expect(row.account).toMatchObject({
            name: 'Alpha', cnpj: VALID_CNPJ, zip: '01310-100', state: 'SP', relationship_type: 'Fabricante', status: 'Ativo',
        });
        expect(row.contact).toMatchObject({ name: 'Ana', email: 'ana@alpha.test', mobile_phone: '(11) 98765-4321' });
    });

    it('merges only the filled columns over an existing Account', () => {
        const existing = {
            ...prepared({ name: 'Nome antigo', cnpj: VALID_CNPJ, city: 'Curitiba', segment: 'Varejo', relationship_type: 'Parceiro' }).account,
            description: 'Observação mantida', tags: ['vip'],
        };
        const merged = mergeImportedAccount(existing, prepared({ name: 'Nome novo', cnpj: VALID_CNPJ, state: 'PR' }));
        expect(merged).toMatchObject({
            name: 'Nome novo', state: 'PR', city: 'Curitiba', segment: 'Varejo', relationship_type: 'Parceiro',
            description: 'Observação mantida', tags: ['vip'],
        });
        expect(merged.branches).toBeUndefined();
    });
});

describe('account import authorization and limits (server side)', () => {
    it.each(['vendedor', 'operacoes'] as const)('refuses %s before opening a transaction', async (role) => {
        const runWithActor = vi.fn();
        const service = createAccountsService({ runWithActor });
        await expect(service.importAccounts(actorWithRole(role), { rows: [{ name: 'Alpha', cnpj: VALID_CNPJ }] }))
            .rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it.each([
        [{ rows: Array.from({ length: MAX_ACCOUNT_IMPORT_ROWS + 1 }, () => ({ name: 'Alpha' })) }, 'no máximo 1000'],
        [{ rows: [] }, 'Lote de empresas inválido'],
        [{ rows: [{ name: 'Alpha', organization_id: ID }] }, ''],
    ])('refuses an invalid batch without touching the database', async (input, message) => {
        const runWithActor = vi.fn();
        const service = createAccountsService({ runWithActor });
        await expect(service.importAccounts(actorWithRole('admin'), input)).rejects.toMatchObject({
            code: 'CRM_VALIDATION', message: expect.stringContaining(message),
        });
        expect(runWithActor).not.toHaveBeenCalled();
    });

    it('no longer exposes the legacy bulk operation', async () => {
        const api = createCustomersApi({ requireActor: async () => actorWithRole('admin') });
        const response = await api(new Request('https://accounts.synthetic.invalid/api/crm/customers', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ op: 'bulkCreateAccounts', args: [[{ name: 'Alpha' }]] }),
        }));
        expect(response.status).toBe(404);
    });
});
