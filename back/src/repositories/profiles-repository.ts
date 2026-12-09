import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ActorTransaction } from '../db/actor';
import { profiles, type Profile } from '../db/schema';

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
    return profile;
}

export async function updateProfile(tx: ActorTransaction, profileId: string, fields: ProfileFields) {
    const input = profileFieldsSchema.parse(fields);
    const [profile] = await tx.update(profiles).set({ ...input, updated_at: new Date() })
        .where(eq(profiles.id, z.uuid().parse(profileId))).returning();
    if (!profile) throw new Error('Perfil não encontrado ou alteração sem permissão.');
    return profile;
}
