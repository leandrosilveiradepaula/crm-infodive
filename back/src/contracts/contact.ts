import { z } from 'zod';

export interface Contact {
    id: string;
    organization_id: string;
    name: string;
    email: string;
    mobile_phone?: string;
    landline_phone?: string;
    role?: string;
    linkedin?: string;
    account_id?: string;
    is_primary: boolean;
    revision?: number;
    created_at: string;
    updated_at: string;
    account?: { id: string; name: string };
}

const text = z.string().trim().max(255).default('');
const phone = z.string().trim().max(40).default('');
const fields = {
    name: z.string().trim().min(1, 'Informe o nome do contato.').max(200),
    email: z.union([z.email('E-mail de contato inválido.'), z.literal('')]).default(''),
    mobile_phone: phone,
    landline_phone: phone,
    role: text,
    linkedin: z.string().trim().max(500).default(''),
    is_primary: z.boolean().default(false),
};

export const contactCreateInputSchema = z.strictObject({ account_id: z.uuid(), ...fields });
export const contactUpdateInputSchema = contactCreateInputSchema.extend({
    id: z.uuid(), revision: z.number().int().nonnegative(),
});
export const contactIdInputSchema = z.strictObject({ account_id: z.uuid(), id: z.uuid() });
export const contactListInputSchema = z.strictObject({ account_id: z.uuid() });
export const contactRecordSchema = contactUpdateInputSchema.extend({
    organization_id: z.uuid(),
    created_at: z.iso.datetime({ offset: true }),
    updated_at: z.iso.datetime({ offset: true }),
});
export type ContactCreateInput = z.infer<typeof contactCreateInputSchema>;
export type ContactUpdateInput = z.infer<typeof contactUpdateInputSchema>;
export type ContactRecord = z.infer<typeof contactRecordSchema>;

/** Every Contato of the Organization, with the name of its Conta (seletores de Parceiros e Stakeholders). */
export const contactDirectoryRecordSchema = contactRecordSchema.extend({
    account: z.strictObject({ id: z.uuid(), name: z.string() }),
});
export type ContactDirectoryRecord = z.infer<typeof contactDirectoryRecordSchema>;
