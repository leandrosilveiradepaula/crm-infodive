import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ActorTransaction } from '../db/actor';
import { profiles, type Profile } from '../db/schema';
import { appendAuditEvent } from './audit-events-repository';
import type { AuditEventInput } from '../contracts/audit-event';
import { themePreferenceSchema, type ThemePreference } from '../contracts/profile-self-service';

const profileFieldsSchema = z.object({
    name: z.string().trim().min(1),
    email: z.email().trim(),
    role: z.enum(['admin', 'vendedor', 'operacoes']),
    status: z.enum(['active', 'archived']),
}).strict();

type ProfileFields = z.infer<typeof profileFieldsSchema>;

export function findProfileById(tx: ActorTransaction, profileId: string) {
    return tx.query.profiles.findFirst({ where: eq(profiles.id, z.uuid().parse(profileId)) });
}

export function listProfiles(tx: ActorTransaction) {
    return tx.select().from(profiles).orderBy(profiles.name, profiles.id);
}

export async function createProfile(tx: ActorTransaction, fields: ProfileFields) {
    const input = profileFieldsSchema.parse(fields);
    // Explicit columns preserve column-level grants: Drizzle's insert builder
    // includes DEFAULT for identity columns that crm_app may not write.
    const result = await tx.execute<Profile>(sql`INSERT INTO ${profiles} (organization_id, name, email, role, status)
        VALUES (NULLIF(current_setting('app.organization_id', true), '')::uuid,
            ${input.name}, ${input.email}, ${input.role}, ${input.status}) RETURNING *`);
    const [profile] = result.rows;
    await appendAuditEvent(tx, {
        action: 'profile.created', entity: 'profiles', entity_id: profile.id, before: null,
        after: { role: profile.role, status: profile.status, email: profile.email, changed_fields: Object.keys(input) },
    });
    return profile;
}

export async function updateProfile(tx: ActorTransaction, profileId: string, fields: ProfileFields,
    audit?: { action: string; details?: AuditEventInput['after'] }) {
    const input = profileFieldsSchema.parse(fields);
    const id = z.uuid().parse(profileId);
    const [previous] = await tx.select().from(profiles).where(eq(profiles.id, id)).for('update');
    if (!previous) throw new Error('Perfil não encontrado ou alteração sem permissão.');
    const [profile] = await tx.update(profiles).set({ ...input, updated_at: new Date() })
        .where(eq(profiles.id, id)).returning();
    if (!profile) throw new Error('Perfil não encontrado ou alteração sem permissão.');
    const changedFields = (Object.keys(input) as Array<keyof ProfileFields>).filter((field) => input[field] !== previous[field]);
    const changedEmail = previous.email !== profile.email;
    await appendAuditEvent(tx, {
        action: audit?.action ?? 'profile.updated', entity: 'profiles', entity_id: profile.id,
        before: { role: previous.role, status: previous.status, changed_fields: changedFields,
            ...(changedEmail ? { email: previous.email } : {}) },
        after: { role: profile.role, status: profile.status, changed_fields: changedFields,
            ...(audit?.details ? { details: audit.details } : {}),
            ...(changedEmail ? { email: profile.email } : {}) },
    });
    return profile;
}

const ownProfileChangesSchema = z.object({
    name: z.string().trim().min(1).max(160).optional(),
    phone: z.string().trim().max(60).optional(),
    theme_preference: themePreferenceSchema.optional(),
}).strict();

type OwnProfileChanges = z.infer<typeof ownProfileChangesSchema>;

async function writeOwnProfile(tx: ActorTransaction, profileId: string, changes: OwnProfileChanges, action: string) {
    const id = z.uuid().parse(profileId);
    const [previous] = await tx.select().from(profiles).where(eq(profiles.id, id)).for('update');
    if (!previous) throw new Error('Perfil não encontrado ou alteração sem permissão.');
    const changedFields = (Object.keys(changes) as Array<keyof OwnProfileChanges>)
        .filter((field) => changes[field] !== previous[field]);
    const [profile] = await tx.update(profiles).set({ ...changes, updated_at: new Date() })
        .where(eq(profiles.id, id)).returning();
    if (!profile) throw new Error('Perfil não encontrado ou alteração sem permissão.');
    await appendAuditEvent(tx, {
        action, entity: 'profiles', entity_id: profile.id,
        before: { changed_fields: changedFields },
        after: { changed_fields: changedFields },
    });
    return profile;
}

/** Name and phone, changed by the Usuário on their own profile (migration 0041 grants these columns). */
export function updateOwnProfile(tx: ActorTransaction, profileId: string, changes: { name?: string; phone?: string }) {
    return writeOwnProfile(tx, profileId, ownProfileChangesSchema.pick({ name: true, phone: true }).parse(changes), 'profile.self_updated');
}

export async function findThemePreference(tx: ActorTransaction, profileId: string): Promise<ThemePreference | null> {
    const [row] = await tx.select({ theme_preference: profiles.theme_preference }).from(profiles)
        .where(eq(profiles.id, z.uuid().parse(profileId)));
    return row ? themePreferenceSchema.nullable().parse(row.theme_preference) : null;
}

export function updateThemePreference(tx: ActorTransaction, profileId: string, theme: ThemePreference) {
    return writeOwnProfile(tx, profileId, { theme_preference: themePreferenceSchema.parse(theme) }, 'profile.theme_changed');
}
