import { describe, expect, it, vi } from 'vitest';
import { contactCreateInputSchema } from '../src/contracts/contact';
import { normalizeContactFields } from '../src/domain/contact-validation';
import { createContactsService } from '../src/services/ContactService';
import { serializeContactRow } from '../src/repositories/contacts-repository';
import type { ContactRow } from '../src/db/schema';
import type { Actor } from '../src/db/actor';

const account = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
describe('contact validation and authorization', () => {
    it('requires a parent account and refuses unknown fields', () => {
        expect(contactCreateInputSchema.safeParse({ name: 'Contato' }).success).toBe(false);
        expect(contactCreateInputSchema.safeParse({ account_id: account, name: 'Contato', organization_id: account }).success).toBe(false);
        expect(contactCreateInputSchema.safeParse({ account_id: account, name: 'Contato', email: 'inválido' }).success).toBe(false);
    });
    it('normalizes optional phones and e-mail without mutating the input', () => {
        const input = contactCreateInputSchema.parse({ account_id: account, name: '  Contato Sintético ', email: 'SYNTHETIC@EXAMPLE.INVALID', mobile_phone: '+55 11 98765-4321' });
        expect(normalizeContactFields(input)).toMatchObject({ ok: true, value: { name: 'Contato Sintético', email: 'synthetic@example.invalid', mobile_phone: '(11) 98765-4321', landline_phone: '' } });
        expect(input.mobile_phone).toBe('+55 11 98765-4321');
        expect(normalizeContactFields({ ...input, mobile_phone: '123' }).ok).toBe(false);
    });
    it('rejects forbidden roles and invalid input before opening a transaction', async () => {
        const runWithActor = vi.fn();
        const service = createContactsService({ runWithActor });
        const operations = { userId: account, organizationId: account, role: 'operacoes' } as Actor;
        for (const method of [service.create, service.update, service.remove]) await expect(method(operations, {})).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.remove({ ...operations, role: 'vendedor' } as Actor, {})).rejects.toMatchObject({ code: 'CRM_FORBIDDEN' });
        await expect(service.create({ ...operations, role: 'admin' } as Actor, { name: 'Sem Conta' })).rejects.toMatchObject({ code: 'CRM_VALIDATION' });
        expect(runWithActor).not.toHaveBeenCalled();
    });
    it('serializes the row of a raw INSERT, whose timestamps arrive from the driver as text', () => {
        const row = { id: account, organization_id: account, account_id: account, name: 'Contato', email: '', mobile_phone: '',
            landline_phone: '', role: '', linkedin: '', is_primary: false, revision: 0,
            created_at: '2026-12-10 12:15:10.885+00', updated_at: new Date('2026-12-10T12:15:10.885Z') } as unknown as ContactRow;
        expect(serializeContactRow(row)).toMatchObject({ created_at: '2026-12-10T12:15:10.885Z', updated_at: '2026-12-10T12:15:10.885Z' });
    });
});
