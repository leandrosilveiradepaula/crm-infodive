import { z } from 'zod';

const auditSnapshotSchema = z.record(z.string(), z.json()).nullable();

/** Context IDs and server timestamps never belong to a caller's input. */
export const auditEventInputSchema = z.strictObject({
    action: z.string().trim().min(1).max(120).regex(/^[a-z][a-z0-9_.]*$/),
    entity: z.string().trim().min(1).max(80).regex(/^[a-z][a-z0-9_]*$/),
    entity_id: z.uuid(),
    before: auditSnapshotSchema,
    after: auditSnapshotSchema,
});

export const auditEventSchema = auditEventInputSchema.extend({
    id: z.uuid(),
    organization_id: z.uuid(),
    actor_id: z.uuid(),
    occurred_at: z.iso.datetime({ offset: true }),
    created_at: z.iso.datetime({ offset: true }),
    updated_at: z.iso.datetime({ offset: true }),
});

export type AuditEventInput = z.infer<typeof auditEventInputSchema>;
export type AuditEvent = z.infer<typeof auditEventSchema>;
