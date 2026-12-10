import { z } from 'zod';

export const LEAD_STATUSES = ['Novo', 'Qualificado', 'Convertido', 'Perdido'] as const;
export const OPEN_LEAD_STATUSES = ['Novo', 'Qualificado'] as const;
export const EDITABLE_LEAD_STATUSES = ['Novo', 'Qualificado', 'Perdido'] as const;

export const leadStatusSchema = z.enum(LEAD_STATUSES);
export const editableLeadStatusSchema = z.enum(EDITABLE_LEAD_STATUSES);

const emailSchema = z.string().trim().max(254).pipe(z.email()).transform((value) => value.toLowerCase());
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const optionalStateSchema = z.string().trim().refine(
    (value) => value === '' || /^[A-Za-z]{2}$/.test(value),
    'UF deve conter 2 letras.',
).nullable().optional();

export const createLeadInputSchema = z.strictObject({
    company: z.string().trim().min(1).max(200),
    contact_name: z.string().trim().min(1).max(160),
    email: emailSchema,
    phone: optionalText(40),
    status: editableLeadStatusSchema.optional(),
    interest: optionalText(160),
    cnpj: optionalText(20),
    ie: optionalText(30),
    zip: optionalText(15),
    street: optionalText(200),
    number: optionalText(30),
    complement: optionalText(120),
    neighborhood: optionalText(120),
    city: optionalText(120),
    state: optionalStateSchema,
});

export const updateLeadPatchSchema = z.strictObject({
    company: z.string().trim().min(1).max(200).optional(),
    contact_name: z.string().trim().min(1).max(160).optional(),
    email: emailSchema.optional(),
    phone: optionalText(40),
    status: editableLeadStatusSchema.optional(),
    interest: optionalText(160),
    cnpj: optionalText(20),
    ie: optionalText(30),
    zip: optionalText(15),
    street: optionalText(200),
    number: optionalText(30),
    complement: optionalText(120),
    neighborhood: optionalText(120),
    city: optionalText(120),
    state: optionalStateSchema,
}).refine((patch) => Object.keys(patch).length > 0, 'Informe ao menos um campo para atualizar.');

export const leadSchema = z.strictObject({
    id: z.uuid(),
    organization_id: z.uuid(),
    owner_id: z.uuid(),
    company: z.string(),
    contact_name: z.string(),
    email: z.string(),
    phone: z.string(),
    status: leadStatusSchema,
    interest: z.string().optional(),
    cnpj: z.string().optional(),
    ie: z.string().optional(),
    zip: z.string().optional(),
    street: z.string().optional(),
    number: z.string().optional(),
    complement: z.string().optional(),
    neighborhood: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    owner: z.string().optional(),
    created_at: z.iso.datetime({ offset: true }),
    updated_at: z.iso.datetime({ offset: true }),
});

export const listLeadsArgsSchema = z.tuple([]);
export const createLeadArgsSchema = z.tuple([createLeadInputSchema]);
export const updateLeadArgsSchema = z.tuple([z.uuid(), updateLeadPatchSchema]);
export const deleteLeadArgsSchema = z.tuple([z.uuid()]);

export type LeadStatus = z.infer<typeof leadStatusSchema>;
export type EditableLeadStatus = z.infer<typeof editableLeadStatusSchema>;
export type CreateLeadInput = z.infer<typeof createLeadInputSchema>;
export type UpdateLeadPatch = z.infer<typeof updateLeadPatchSchema>;
export type Lead = z.infer<typeof leadSchema>;

export const leadConversionInputSchema = createLeadInputSchema.pick({
    ie: true, zip: true, street: true, number: true, complement: true,
    neighborhood: true, city: true, state: true,
}).extend({
    cnpj: z.string().trim().regex(/^(?:[0-9]{14}|[0-9]{2}\.[0-9]{3}\.[0-9]{3}\/[0-9]{4}-[0-9]{2})$/, 'Informe um CNPJ válido.'),
});

export const convertLeadArgsSchema = z.tuple([z.uuid(), leadConversionInputSchema]);
export type LeadConversionInput = z.infer<typeof leadConversionInputSchema>;
export interface LeadConversionReceipt {
    account_id: string;
    contact_id: string;
    deal_id: string;
}
