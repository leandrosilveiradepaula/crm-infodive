import { z } from 'zod';
import { acceptanceChecklistSchema, type AcceptanceChecklist } from './acceptance-term';

export const EMPTY_DELIVERY_CHECKLIST: AcceptanceChecklist = {
    licenses_generated: false,
    hardware_shipped: false,
    access_credentials_created: false,
    onboarding_scheduled: false,
    documentation_sent: false,
};

export type DeliveryStatus = 'pending' | 'in_progress' | 'completed';

export interface DeliveryChecklist {
    id: string;
    responsible_id: string;
    responsible_name: string;
    status: DeliveryStatus;
    checklist: AcceptanceChecklist;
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
    checklist: acceptanceChecklistSchema,
    revision,
});
export const updateDeliveryArgsSchema = z.tuple([z.uuid(), updateDeliverySchema]);
export const issueAcceptanceTermArgsSchema = z.tuple([z.uuid(), revision]);
export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type UpdateDeliveryInput = z.infer<typeof updateDeliverySchema>;
