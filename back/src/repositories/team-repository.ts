import { and, eq, inArray, sql } from 'drizzle-orm';
import type { ActorTransaction } from '../db/actor';
import { organizations, profiles } from '../db/schema';

const organizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;
const publicColumns = {
    id: profiles.id, name: profiles.name, email: profiles.email, role: profiles.role,
    status: profiles.status, last_login_at: profiles.last_login_at,
};

/** One organization lock serializes team changes and protects the last-admin invariant. */
export async function lockTeamOrganization(tx: ActorTransaction) {
    await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, organizationId)).for('update');
}

export function listTeamMembers(tx: ActorTransaction) {
    return tx.select(publicColumns).from(profiles).where(eq(profiles.organization_id, organizationId))
        .orderBy(profiles.name, profiles.id);
}

export function lockTeamMembers(tx: ActorTransaction, ids: string[]) {
    return tx.select(publicColumns).from(profiles).where(and(eq(profiles.organization_id, organizationId), inArray(profiles.id, ids)))
        .orderBy(profiles.id).for('update');
}

export async function activeAdminCount(tx: ActorTransaction) {
    const rows = await tx.select({ id: profiles.id }).from(profiles).where(and(
        eq(profiles.organization_id, organizationId), eq(profiles.role, 'admin'), eq(profiles.status, 'active')));
    return rows.length;
}
