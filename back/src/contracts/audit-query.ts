import { z } from 'zod';

export const auditCursorSchema = z.strictObject({
    occurredAt: z.iso.datetime({ offset: true }),
    id: z.uuid(),
});

export const auditQueryInputSchema = z.strictObject({
    from: z.iso.datetime({ offset: true }).optional(),
    to: z.iso.datetime({ offset: true }).optional(),
    actorId: z.uuid().optional(),
    action: z.string().trim().min(1).max(120).regex(/^[a-z][a-z0-9_.]*$/).optional(),
    pageSize: z.number().int().min(1).max(100).default(25),
    cursor: auditCursorSchema.optional(),
}).refine((input) => !input.from || !input.to || Date.parse(input.from) <= Date.parse(input.to), {
    message: 'O fim do período deve ser igual ou posterior ao início.', path: ['to'],
});

/** Public projection approved for FR-38; snapshots and identity-provider data stay on the server. */
export const auditEntrySchema = z.strictObject({
    id: z.uuid(),
    actorId: z.uuid(),
    actorName: z.string(),
    occurredAt: z.iso.datetime({ offset: true }),
    action: z.string(),
    entity: z.string(),
    entityId: z.uuid(),
});

export const auditQueryResultSchema = z.strictObject({
    events: z.array(auditEntrySchema).max(100),
    nextCursor: auditCursorSchema.nullable(),
});

export const auditFilterOptionsSchema = z.strictObject({
    people: z.array(z.strictObject({ id: z.uuid(), name: z.string() })),
    actions: z.array(z.string()),
});

export const auditQueryArgsSchema = z.tuple([auditQueryInputSchema]);
export const auditOptionsArgsSchema = z.tuple([]);
export type AuditQueryInput = z.input<typeof auditQueryInputSchema>;
export type ParsedAuditQuery = z.output<typeof auditQueryInputSchema>;
export type AuditCursor = z.infer<typeof auditCursorSchema>;
export type AuditQueryResult = z.infer<typeof auditQueryResultSchema>;
export type AuditFilterOptions = z.infer<typeof auditFilterOptionsSchema>;
