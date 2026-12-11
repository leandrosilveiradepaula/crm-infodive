import { z } from 'zod';

/** Delivery steps printed on the term, in order. */
export const ACCEPTANCE_CHECKLIST = {
    licenses_generated: 'Licenças Geradas',
    hardware_shipped: 'Hardware Enviado / Entregue',
    access_credentials_created: 'Credenciais de Acesso Criadas',
    onboarding_scheduled: 'Onboarding Agendado',
    documentation_sent: 'Documentação Técnica Enviada',
} as const;
export type AcceptanceChecklistKey = keyof typeof ACCEPTANCE_CHECKLIST;

export const acceptanceChecklistSchema = z.strictObject({
    licenses_generated: z.boolean(),
    hardware_shipped: z.boolean(),
    access_credentials_created: z.boolean(),
    onboarding_scheduled: z.boolean(),
    documentation_sent: z.boolean(),
});
export type AcceptanceChecklist = z.infer<typeof acceptanceChecklistSchema>;
