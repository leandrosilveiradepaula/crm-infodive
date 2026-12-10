import { describe, expect, it } from 'vitest';
import {
    hasNonBillingAccountMutation,
    normalizeAccountFields,
    normalizeAndValidateCep,
    normalizeAndValidateCnpj,
    normalizeAndValidatePhone,
    normalizeAndValidateState,
} from '../src/domain/account-validation';

describe('account domain normalization and validation (FR-5 / Story 5.1)', () => {
    it('normalizes valid CNPJs and rejects malformed or invalid check digits', () => {
        expect(normalizeAndValidateCnpj('11222333000181')).toEqual({ ok: true, value: '11.222.333/0001-81' });
        expect(normalizeAndValidateCnpj(' 11.222.333/0001-81 ')).toEqual({ ok: true, value: '11.222.333/0001-81' });
        expect(normalizeAndValidateCnpj('11444777000161')).toEqual({ ok: true, value: '11.444.777/0001-61' });
        expect(normalizeAndValidateCnpj('')).toEqual({ ok: true, value: null });
        expect(normalizeAndValidateCnpj(null)).toEqual({ ok: true, value: null });

        expect(normalizeAndValidateCnpj('11222333000182').ok).toBe(false);
        expect(normalizeAndValidateCnpj('00000000000000').ok).toBe(false);
        expect(normalizeAndValidateCnpj('11111111111111').ok).toBe(false);
        expect(normalizeAndValidateCnpj('12345678901').ok).toBe(false);
    });

    it('normalizes valid CEPs and rejects invalid lengths or all-zero values', () => {
        expect(normalizeAndValidateCep('01310100')).toEqual({ ok: true, value: '01310-100' });
        expect(normalizeAndValidateCep('01.310-100')).toEqual({ ok: true, value: '01310-100' });
        expect(normalizeAndValidateCep('   ')).toEqual({ ok: true, value: null });

        expect(normalizeAndValidateCep('00000000').ok).toBe(false);
        expect(normalizeAndValidateCep('1234').ok).toBe(false);
        expect(normalizeAndValidateCep('013101009').ok).toBe(false);
    });

    it('normalizes valid Brazilian landline and mobile phones and rejects invalid numbers', () => {
        expect(normalizeAndValidatePhone('11987654321')).toEqual({ ok: true, value: '(11) 98765-4321' });
        expect(normalizeAndValidatePhone('+55 (11) 98765-4321')).toEqual({ ok: true, value: '(11) 98765-4321' });
        expect(normalizeAndValidatePhone('1132654321')).toEqual({ ok: true, value: '(11) 3265-4321' });
        expect(normalizeAndValidatePhone('551132654321')).toEqual({ ok: true, value: '(11) 3265-4321' });
        expect(normalizeAndValidatePhone('')).toEqual({ ok: true, value: null });

        expect(normalizeAndValidatePhone('11887654321').ok).toBe(false);
        expect(normalizeAndValidatePhone('01987654321').ok).toBe(false);
        expect(normalizeAndValidatePhone('11999999999').ok).toBe(false);
        expect(normalizeAndValidatePhone('12345').ok).toBe(false);
    });

    it('normalizes Brazilian states and rejects unknown UFs', () => {
        expect(normalizeAndValidateState('sp')).toEqual({ ok: true, value: 'SP' });
        expect(normalizeAndValidateState('')).toEqual({ ok: true, value: '' });
        expect(normalizeAndValidateState('XX').ok).toBe(false);
    });

    it('validates account and branch payloads together and rejects duplicate branch CNPJs', () => {
        const valid = normalizeAccountFields({
            name: '  Empresa Sintética Ltda  ',
            cnpj: '11222333000181',
            ie: '123456',
            segment: 'Tecnologia',
            relationship_type: 'Cliente',
            status: 'Ativo',
            phone: '+55 11 98765-4321',
            zip: '01310100',
            street: 'Av. Paulista',
            number: '1000',
            complement: 'Conj 10',
            neighborhood: 'Bela Vista',
            city: 'São Paulo',
            state: 'sp',
            payment_terms: '30 dias',
            tags: ['Enterprise', 'enterprise', '  VIP '],
            description: 'Conta de teste',
            branches: [
                {
                    name: 'Filial Sul',
                    cnpj: '11444777000161',
                    ie: '789',
                    phone: '4133334444',
                    zip: '80010000',
                    street: 'Rua XV',
                    number: '50',
                    complement: '',
                    neighborhood: 'Centro',
                    city: 'Curitiba',
                    state: 'pr',
                    payment_terms: '45 dias',
                },
            ],
        });
        expect(valid.ok).toBe(true);
        if (!valid.ok) throw new Error(valid.reason);
        expect(valid.value).toMatchObject({
            name: 'Empresa Sintética Ltda',
            cnpj: '11.222.333/0001-81',
            phone: '(11) 98765-4321',
            zip: '01310-100',
            state: 'SP',
            tags: ['Enterprise', 'VIP'],
        });
        expect(valid.value.branches?.[0]).toMatchObject({
            cnpj: '11.444.777/0001-61',
            phone: '(41) 3333-4444',
            zip: '80010-000',
            state: 'PR',
        });

        const duplicateBranchCnpj = normalizeAccountFields({
            name: 'Empresa Duplicada',
            segment: 'Geral',
            relationship_type: 'Cliente',
            status: 'Ativo',
            tags: [],
            description: '',
            branches: [
                { name: 'Filial 1', cnpj: '11444777000161' },
                { name: 'Filial 2', cnpj: '11.444.777/0001-61' },
            ],
        });
        expect(duplicateBranchCnpj.ok).toBe(false);
    });

    it('detects any non-billing change or branch structure change for Operations scope enforcement', () => {
        const existing = {
            name: 'Conta Base',
            segment: 'Tecnologia',
            relationship_type: 'Cliente',
            status: 'Ativo',
            phone: '(11) 98765-4321',
            tags: ['VIP'],
            description: 'Nota',
        };
        const branchId = '11111111-1111-4111-8111-111111111111';
        const existingBranches = [{ id: branchId, name: 'Filial 1', phone: '(11) 3265-4321' }];

        const billingOnlyChange = normalizeAccountFields({
            ...existing,
            relationship_type: 'Cliente',
            status: 'Ativo',
            cnpj: '11222333000181',
            payment_terms: '60 dias',
            branches: [{ id: branchId, name: 'Filial 1', phone: '(11) 3265-4321', payment_terms: '45 dias' }],
        });
        expect(billingOnlyChange.ok).toBe(true);
        if (!billingOnlyChange.ok) throw new Error(billingOnlyChange.reason);
        expect(hasNonBillingAccountMutation(existing, existingBranches, billingOnlyChange.value)).toBe(false);

        expect(hasNonBillingAccountMutation(existing, existingBranches, {
            ...billingOnlyChange.value,
            name: 'Outro Nome',
        })).toBe(true);
        expect(hasNonBillingAccountMutation(existing, existingBranches, {
            ...billingOnlyChange.value,
            phone: '(11) 91234-5678',
        })).toBe(true);
        expect(hasNonBillingAccountMutation(existing, existingBranches, {
            ...billingOnlyChange.value,
            branches: [...(billingOnlyChange.value.branches ?? []), {
                name: 'Filial Nova', cnpj: null, ie: '', phone: null, zip: null, street: '', number: '',
                complement: '', neighborhood: '', city: '', state: '', payment_terms: '',
            }],
        })).toBe(true);
        expect(hasNonBillingAccountMutation(existing, existingBranches, {
            ...billingOnlyChange.value,
            branches: [],
        })).toBe(true);
    });
});
