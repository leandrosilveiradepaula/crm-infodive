import { describe, expect, it, vi } from 'vitest';
import type { Actor } from '../src/db/actor';
import { createLeadsApi, handleLeadsApi } from '../src/api/leads';
import { createLeadInputSchema, updateLeadPatchSchema } from '../src/contracts/lead';
import { isOpenLeadStatus, leadHasLinks, normalizeLeadForCreate, normalizeLeadPatch } from '../src/domain/lead';
import { createLeadsService } from '../src/services/LeadService';

const ID = '11111111-1111-4111-8111-111111111111';
const ORG = '22222222-2222-4222-8222-222222222222';
const validLead = {
    company: 'acme tecnologia da silva',
    contact_name: 'maria de souza',
    email: '  MARIA@EXAMPLE.INVALID  ',
    phone: '11988887777',
    interest: 'servidores ibm power',
} as const;

const request = (op: string, args: unknown[], origin = 'http://localhost') => new Request('http://localhost/api/crm/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ op, args }),
});

describe('lead strict contracts and domain normalization (Story 5.4 / MP-6)', () => {
    it.each([
        'organization_id', 'owner_id', 'owner', 'id', 'value',
        'assigned_to', 'created_at', 'updated_at', 'converted_account_id', 'extra_field',
    ])('rejects caller-owned or undeclared field %s on create and update', (field) => {
        expect(createLeadInputSchema.safeParse({ ...validLead, [field]: 'injected' }).success).toBe(false);
        expect(updateLeadPatchSchema.safeParse({ company: 'Acme', [field]: 'injected' }).success).toBe(false);
    });

    it('accepts required fields with optional fields omitted, empty, or null', () => {
        const minimal = createLeadInputSchema.parse({
            company: 'Empresa Sintética',
            contact_name: 'Contato Sintético',
            email: 'contato@example.invalid',
        });
        expect(minimal.email).toBe('contato@example.invalid');

        const withEmptyOptionals = createLeadInputSchema.parse({
            company: 'Empresa Sintética',
            contact_name: 'Contato Sintético',
            email: 'contato@example.invalid',
            phone: '',
            interest: '',
            cnpj: null,
            state: '',
        });
        expect(withEmptyOptionals.phone).toBe('');
        expect(withEmptyOptionals.state).toBe('');
    });

    it('rejects invalid status, blank required fields, invalid email, invalid UF, and empty patch', () => {
        expect(createLeadInputSchema.safeParse({ ...validLead, company: '   ' }).success).toBe(false);
        expect(createLeadInputSchema.safeParse({ ...validLead, contact_name: '' }).success).toBe(false);
        expect(createLeadInputSchema.safeParse({ ...validLead, email: 'not-an-email' }).success).toBe(false);
        expect(createLeadInputSchema.safeParse({ ...validLead, status: 'Convertido' }).success).toBe(false);
        expect(createLeadInputSchema.safeParse({ ...validLead, status: 'Em Contato' }).success).toBe(false);
        expect(createLeadInputSchema.safeParse({ ...validLead, state: 'SAO' }).success).toBe(false);
        expect(updateLeadPatchSchema.safeParse({}).success).toBe(false);
        expect(updateLeadPatchSchema.safeParse({ status: 'Convertido' }).success).toBe(false);
    });

    it('normalizes lead fields and classifies open vs linked statuses in domain', () => {
        const normalized = normalizeLeadForCreate(createLeadInputSchema.parse({
            ...validLead,
            cnpj: '12345678000199',
            zip: '01310100',
            street: 'avenida paulista',
            state: 'sp',
        }));
        expect(normalized).toMatchObject({
            company: 'Acme Tecnologia da Silva',
            contact_name: 'Maria de Souza',
            email: 'maria@example.invalid',
            phone: '(11) 98888-7777',
            status: 'Novo',
            cnpj: '12.345.678/0001-99',
            zip: '01310-100',
            street: 'Avenida Paulista',
            state: 'SP',
        });

        expect(normalizeLeadPatch({ phone: '', state: 'rj' })).toEqual({ phone: null, state: 'RJ' });
        expect(isOpenLeadStatus('Novo')).toBe(true);
        expect(isOpenLeadStatus('Qualificado')).toBe(true);
        expect(isOpenLeadStatus('Convertido')).toBe(false);
        expect(isOpenLeadStatus('Perdido')).toBe(false);
        expect(leadHasLinks('Convertido')).toBe(true);
        expect(leadHasLinks('Novo')).toBe(false);
        expect(leadHasLinks('Qualificado')).toBe(false);
        expect(leadHasLinks('Perdido')).toBe(false);
    });
});

describe('leads API contract, origin and permission boundaries', () => {
    it('fails closed with default requestActor, rejects extra fields with CRM_VALIDATION and foreign origin with CRM_FORBIDDEN_ORIGIN', async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const unauthenticated = await handleLeadsApi(request('getLeads', []));
            expect(unauthenticated.status).toBe(401);
            expect(await unauthenticated.json()).toMatchObject({ ok: false, error: { code: 'CRM_UNAUTHENTICATED' } });

            const runWithActor = vi.fn();
            const adminActor = { userId: ID, organizationId: ORG, role: 'admin' } as Actor;
            const api = createLeadsApi({
                requestActor: async () => adminActor,
                service: createLeadsService({ runWithActor }),
            });

            const extraOnCreate = await api(request('createLead', [{ ...validLead, organization_id: ORG }]));
            expect(extraOnCreate.status).toBe(400);
            expect(await extraOnCreate.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });

            const extraOnUpdate = await api(request('updateLead', [ID, { company: 'Acme', owner_id: ID }]));
            expect(extraOnUpdate.status).toBe(400);
            expect(await extraOnUpdate.json()).toMatchObject({ ok: false, error: { code: 'CRM_VALIDATION' } });

            const foreignOrigin = await api(request('createLead', [validLead], 'https://evil.example.invalid'));
            expect(foreignOrigin.status).toBe(403);
            expect(await foreignOrigin.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN_ORIGIN' } });

            expect(runWithActor).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllEnvs();
        }
    });

    it('denies operacoes on all lead operations and vendedor on deleteLead before opening any transaction', async () => {
        vi.stubEnv('SITE_URL', 'http://localhost');
        try {
            const runWithActor = vi.fn();
            const opsActor = { userId: ID, organizationId: ORG, role: 'operacoes' } as Actor;
            const opsApi = createLeadsApi({
                requestActor: async () => opsActor,
                service: createLeadsService({ runWithActor }),
            });

            for (const [op, args] of [
                ['getLeads', []],
                ['createLead', [validLead]],
                ['updateLead', [ID, { company: 'Nova' }]],
                ['deleteLead', [ID]],
            ] as const) {
                const response = await opsApi(request(op, [...args]));
                expect(response.status).toBe(403);
                expect(await response.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });
            }

            const sellerActor = { userId: ID, organizationId: ORG, role: 'vendedor' } as Actor;
            const sellerApi = createLeadsApi({
                requestActor: async () => sellerActor,
                service: createLeadsService({ runWithActor }),
            });
            const sellerDelete = await sellerApi(request('deleteLead', [ID]));
            expect(sellerDelete.status).toBe(403);
            expect(await sellerDelete.json()).toMatchObject({ ok: false, error: { code: 'CRM_FORBIDDEN' } });

            expect(runWithActor).not.toHaveBeenCalled();
        } finally {
            vi.unstubAllEnvs();
        }
    });
});
