import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import type { ActorTransaction } from '../db/actor';
import { profiles } from '../db/schema';
import { authAccount } from '../db/schema/auth';
import { MAIL_ACCOUNT_PROVIDER_ID } from '../domain/mail-consent';

/** Access and refresh tokens arrive and leave this repository already encrypted. */
export interface MailTokens {
    accessToken: string | null;
    refreshToken: string | null;
    idToken: string | null;
    accessTokenExpiresAt: Date | null;
    scope: string | null;
}
export interface MailAccount extends MailTokens { id: string; }
export interface MicrosoftIdentity { authUserId: string; oid: string; }

const currentUserId = sql`NULLIF(current_setting('app.user_id', true), '')::uuid`;
const currentOrganizationId = sql`NULLIF(current_setting('app.organization_id', true), '')::uuid`;

/** The auth table does not enforce profile scope. Resolve it through the organization's profiles. */
function mailAccountFor(profileId: string | typeof currentUserId) {
    return and(
        eq(authAccount.providerId, MAIL_ACCOUNT_PROVIDER_ID),
        sql`${authAccount.userId} = (SELECT ${profiles.auth_user_id} FROM ${profiles}
            WHERE ${profiles.id} = ${profileId} AND ${profiles.organization_id} = ${currentOrganizationId})`,
    );
}

const ownMailAccount = mailAccountFor(currentUserId);

/** Serialize consent writes against team archival for the same profile. */
export async function lockMailConnection(tx: ActorTransaction, profileId: string | typeof currentUserId = currentUserId) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('mail-connection:' || ${profileId}::uuid::text, 0))`);
}

export async function findMicrosoftIdentity(tx: ActorTransaction): Promise<MicrosoftIdentity | null> {
    await lockMailConnection(tx, currentUserId);
    const [row] = await tx.select({ authUserId: profiles.auth_user_id, oid: profiles.ms_oid })
        .from(profiles).where(and(eq(profiles.id, currentUserId), eq(profiles.organization_id, currentOrganizationId),
            eq(profiles.status, 'active'))).limit(1);
    return row?.authUserId && row.oid ? { authUserId: row.authUserId, oid: row.oid } : null;
}

export async function findMailAccount(tx: ActorTransaction): Promise<MailAccount | null> {
    const [row] = await tx.select({
        id: authAccount.id,
        accessToken: authAccount.accessToken,
        refreshToken: authAccount.refreshToken,
        idToken: authAccount.idToken,
        accessTokenExpiresAt: authAccount.accessTokenExpiresAt,
        scope: authAccount.scope,
    }).from(authAccount).where(ownMailAccount).limit(1);
    return row ?? null;
}

/** Reconnecting replaces the row, so cursors sealed for the previous connection stop working. */
export async function saveMailAccount(tx: ActorTransaction, identity: MicrosoftIdentity, tokens: MailTokens): Promise<void> {
    await tx.delete(authAccount).where(ownMailAccount);
    const row = { ...tokens, id: randomUUID(), userId: identity.authUserId, updatedAt: new Date() };
    await tx.insert(authAccount)
        .values({ ...row, providerId: MAIL_ACCOUNT_PROVIDER_ID, accountId: identity.oid })
        .onConflictDoUpdate({ target: [authAccount.providerId, authAccount.accountId], set: row });
}

/** Updates only: a refresh finishing after a disconnect must not restore the connection. */
export async function updateMailTokens(tx: ActorTransaction, id: string, tokens: Partial<MailTokens>): Promise<boolean> {
    await lockMailConnection(tx);
    const rows = await tx.update(authAccount).set({ ...tokens, updatedAt: new Date() })
        .where(and(eq(authAccount.id, id), ownMailAccount)).returning({ id: authAccount.id });
    return rows.length === 1;
}

export async function deleteMailAccount(tx: ActorTransaction, profileId?: string): Promise<boolean> {
    const owner = profileId ?? currentUserId;
    await lockMailConnection(tx, owner);
    const rows = await tx.delete(authAccount).where(mailAccountFor(owner)).returning({ id: authAccount.id });
    return rows.length > 0;
}

export type MailAccountRepository = {
    findMicrosoftIdentity: typeof findMicrosoftIdentity;
    findMailAccount: typeof findMailAccount;
    saveMailAccount: typeof saveMailAccount;
    updateMailTokens: typeof updateMailTokens;
    deleteMailAccount: typeof deleteMailAccount;
};
