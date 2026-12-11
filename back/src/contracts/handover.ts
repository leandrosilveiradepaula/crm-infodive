import { z } from 'zod';
import { ACCEPTANCE_CHECKLIST, type AcceptanceChecklist } from './acceptance-term';

export const EMPTY_DELIVERY_CHECKLIST: AcceptanceChecklist = {
    licenses_generated: false,
    hardware_shipped: false,
    access_credentials_created: false,
    onboarding_scheduled: false,
    documentation_sent: false,
};

export const deliveryTypeSchema = z.enum(['hardware', 'software', 'services']);
export type DeliveryType = z.infer<typeof deliveryTypeSchema>;
export const DELIVERY_TYPE_LABELS: Record<DeliveryType, string> = {
    hardware: 'Hardware', software: 'Software', services: 'Serviços',
};

export type DeliveryStep = { key: string; label: string };

export const DEFAULT_DELIVERY_STEPS = Object.entries(ACCEPTANCE_CHECKLIST).map(([key, label]) => ({ key, label }));
export type DeliveryChecks = Record<string, boolean>;
export type DeliveryTemplates = Record<DeliveryType, { labels: string[]; revision: number }>;

const labelsSchema = z.array(z.string().trim().min(1).max(160)).min(1).max(30);
const saveDeliveryTemplateSchema = z.strictObject({
    type: deliveryTypeSchema,
    labels: labelsSchema.refine(labels => new Set(labels.map(label => label.toLocaleLowerCase('pt-BR'))).size === labels.length, {
        error: 'Cada item deve ter um rótulo diferente.',
    }),
    revision: z.number().int().nonnegative(),
});
export const saveDeliveryTemplateArgsSchema = z.tuple([saveDeliveryTemplateSchema]);
export type SaveDeliveryTemplateInput = z.infer<typeof saveDeliveryTemplateSchema>;

export type DeliveryStatus = 'pending' | 'in_progress' | 'completed';

export interface DeliveryChecklist {
    id: string;
    responsible_id: string;
    responsible_name: string;
    status: DeliveryStatus;
    checklist: DeliveryChecks;
    steps: DeliveryStep[];
    revision: number;
    acceptance_term_file_id: string | null;
}

export interface DeliveryDetails {
    checklist: DeliveryChecklist | null;
    assignees: { id: string; name: string }[];
}

const responsibleId = z.uuid({ error: 'Selecione o responsável pela entrega.' });
const revision = z.number().int().positive();
export const deliveryOrderArgsSchema = z.tuple([z.uuid()]);
const createDeliverySchema = z.strictObject({ responsible_id: responsibleId });
export const createDeliveryArgsSchema = z.tuple([z.uuid(), createDeliverySchema]);
const updateDeliverySchema = z.strictObject({
    responsible_id: responsibleId,
    checklist: z.record(z.string(), z.boolean()),
    revision,
});
export const updateDeliveryArgsSchema = z.tuple([z.uuid(), updateDeliverySchema]);
export const issueAcceptanceTermArgsSchema = z.tuple([z.uuid(), revision]);
export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type UpdateDeliveryInput = z.infer<typeof updateDeliverySchema>;
