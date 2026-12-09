import { describe, expect, it } from 'vitest';
import { auditEventInputSchema, auditEventSchema } from '../src/contracts/audit-event';

const ID = '11111111-2222-4333-8444-555555555555';
const input = { action: 'profile.updated', entity: 'profiles', entity_id: ID,
    before: { role: 'vendedor', email: 'old@example.invalid' },
    after: { role: 'admin', email: 'new@example.invalid', changed_fields: ['email', 'role'] } };

describe('audit event contract', () => {
    it('accepts structured before/after snapshots and null creation snapshots', () => {
        expect(auditEventInputSchema.parse(input)).toEqual(input);
        expect(auditEventInputSchema.parse({ ...input, before: null }).before).toBeNull();
    });

    it.each(['actor_id', 'organization_id', 'occurred_at', 'id', 'created_at', 'updated_at', 'extra'])
        ('refuses caller-supplied %s in event input', (field) => {
            expect(auditEventInputSchema.safeParse({ ...input, [field]: ID }).success).toBe(false);
        });

    it.each([
        { action: '' }, { entity: 'invalid entity' }, { entity_id: 'not-a-uuid' },
        { before: ['not an object'] }, { after: { invalid: undefined } }, { after: { date: new Date() } },
    ])('refuses invalid event content: %j', (invalid) => {
        expect(auditEventInputSchema.safeParse({ ...input, ...invalid }).success).toBe(false);
    });

    it('validates the persisted context and timestamp in the complete event', () => {
        const time = '2026-12-09T12:00:00.000Z';
        const event = { ...input, id: ID, actor_id: ID, organization_id: ID,
            occurred_at: time, created_at: time, updated_at: time };
        expect(auditEventSchema.parse(event)).toEqual(event);
        expect(auditEventSchema.safeParse({ ...event, actor_id: null }).success).toBe(false);
        expect(auditEventSchema.safeParse({ ...event, occurred_at: 'invalid' }).success).toBe(false);
    });
});
