import {
    OPEN_LEAD_STATUSES,
    type CreateLeadInput,
    type EditableLeadStatus,
    type LeadStatus,
    type UpdateLeadPatch,
} from '../contracts/lead';
import { normalizeCasing, normalizePhone, normalizeTaxId, normalizeZip } from '../contracts/string-utils';

export interface NormalizedLeadInsert {
    readonly company: string;
    readonly contact_name: string;
    readonly email: string;
    readonly phone: string | null;
    readonly status: EditableLeadStatus;
    readonly interest: string | null;
    readonly cnpj: string | null;
    readonly ie: string | null;
    readonly zip: string | null;
    readonly street: string | null;
    readonly number: string | null;
    readonly complement: string | null;
    readonly neighborhood: string | null;
    readonly city: string | null;
    readonly state: string | null;
}

export type NormalizedLeadPatch = Partial<NormalizedLeadInsert>;

function normalizeOptional(value: string | null | undefined, transform?: (raw: string) => string): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    const formatted = transform ? transform(trimmed) : trimmed;
    return formatted.trim() || null;
}

export function isOpenLeadStatus(status: LeadStatus): boolean {
    return (OPEN_LEAD_STATUSES as readonly string[]).includes(status);
}

export function leadHasLinks(status: LeadStatus): boolean {
    return status === 'Convertido';
}

export function normalizeLeadForCreate(input: CreateLeadInput): NormalizedLeadInsert {
    return {
        company: normalizeCasing(input.company, 'name'),
        contact_name: normalizeCasing(input.contact_name, 'name'),
        email: input.email.trim().toLowerCase(),
        phone: normalizeOptional(input.phone, normalizePhone),
        status: input.status ?? 'Novo',
        interest: normalizeOptional(input.interest, (v) => normalizeCasing(v, 'name')),
        cnpj: normalizeOptional(input.cnpj, normalizeTaxId),
        ie: normalizeOptional(input.ie),
        zip: normalizeOptional(input.zip, normalizeZip),
        street: normalizeOptional(input.street, (v) => normalizeCasing(v, 'address')),
        number: normalizeOptional(input.number),
        complement: normalizeOptional(input.complement),
        neighborhood: normalizeOptional(input.neighborhood, (v) => normalizeCasing(v, 'address')),
        city: normalizeOptional(input.city, (v) => normalizeCasing(v, 'address')),
        state: normalizeOptional(input.state, (v) => v.toUpperCase()),
    };
}

export function normalizeLeadPatch(patch: UpdateLeadPatch): NormalizedLeadPatch {
    const out: Record<string, string | null> = {};
    if (patch.company !== undefined) out.company = normalizeCasing(patch.company, 'name');
    if (patch.contact_name !== undefined) out.contact_name = normalizeCasing(patch.contact_name, 'name');
    if (patch.email !== undefined) out.email = patch.email.trim().toLowerCase();
    if (patch.phone !== undefined) out.phone = normalizeOptional(patch.phone, normalizePhone);
    if (patch.status !== undefined) out.status = patch.status;
    if (patch.interest !== undefined) out.interest = normalizeOptional(patch.interest, (v) => normalizeCasing(v, 'name'));
    if (patch.cnpj !== undefined) out.cnpj = normalizeOptional(patch.cnpj, normalizeTaxId);
    if (patch.ie !== undefined) out.ie = normalizeOptional(patch.ie);
    if (patch.zip !== undefined) out.zip = normalizeOptional(patch.zip, normalizeZip);
    if (patch.street !== undefined) out.street = normalizeOptional(patch.street, (v) => normalizeCasing(v, 'address'));
    if (patch.number !== undefined) out.number = normalizeOptional(patch.number);
    if (patch.complement !== undefined) out.complement = normalizeOptional(patch.complement);
    if (patch.neighborhood !== undefined) out.neighborhood = normalizeOptional(patch.neighborhood, (v) => normalizeCasing(v, 'address'));
    if (patch.city !== undefined) out.city = normalizeOptional(patch.city, (v) => normalizeCasing(v, 'address'));
    if (patch.state !== undefined) out.state = normalizeOptional(patch.state, (v) => v.toUpperCase());
    return out as NormalizedLeadPatch;
}
