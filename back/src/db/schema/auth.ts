import { sql } from 'drizzle-orm';
import {
    boolean,
    index,
    pgPolicy,
    pgRole,
    pgSchema,
    text,
    timestamp,
    uniqueIndex,
} from 'drizzle-orm/pg-core';

const appRole = pgRole('crm_app').existing();

/**
 * Better Auth core tables live in the isolated Postgres schema `auth` (AD-9, AD-16).
 *
 * These tables store pre-organization authentication state (users, sessions,
 * OAuth accounts, PKCE/verification rows) written before an actor exists:
 * - They intentionally have no `organization_id`, no `role`/permission columns,
 *   and no `require_actor_context` trigger.
 * - No business table in `public` has a foreign key to `auth.*`; only
 *   `public.profiles.auth_user_id` stores the opaque identifier.
 * - RLS + FORCE RLS restrict runtime access exclusively to `crm_app`;
 *   `crm_public` and `PUBLIC` have zero privileges on schema `auth`.
 */
export const authSchema = pgSchema('auth');

export const authUser = authSchema.table(
    'user',
    {
        id: text('id').primaryKey(),
        name: text('name').notNull(),
        email: text('email').notNull().unique(),
        emailVerified: boolean('email_verified').default(false).notNull(),
        image: text('image'),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    () => [
        pgPolicy('auth_user_app_all', {
            for: 'all',
            to: appRole,
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const authSession = authSchema.table(
    'session',
    {
        id: text('id').primaryKey(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        token: text('token').notNull().unique(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
        ipAddress: text('ip_address'),
        userAgent: text('user_agent'),
        userId: text('user_id')
            .notNull()
            .references(() => authUser.id, { onDelete: 'cascade' }),
    },
    (table) => [
        index('auth_session_user_id_idx').on(table.userId),
        index('auth_session_expires_at_idx').on(table.expiresAt),
        pgPolicy('auth_session_app_all', {
            for: 'all',
            to: appRole,
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const authAccount = authSchema.table(
    'account',
    {
        id: text('id').primaryKey(),
        accountId: text('account_id').notNull(),
        providerId: text('provider_id').notNull(),
        userId: text('user_id')
            .notNull()
            .references(() => authUser.id, { onDelete: 'cascade' }),
        accessToken: text('access_token'),
        refreshToken: text('refresh_token'),
        idToken: text('id_token'),
        accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
        refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
        scope: text('scope'),
        password: text('password'),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('auth_account_user_id_idx').on(table.userId),
        uniqueIndex('auth_account_provider_account_unique').on(table.providerId, table.accountId),
        pgPolicy('auth_account_app_all', {
            for: 'all',
            to: appRole,
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const authVerification = authSchema.table(
    'verification',
    {
        id: text('id').primaryKey(),
        identifier: text('identifier').notNull(),
        value: text('value').notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
    },
    (table) => [
        index('auth_verification_identifier_idx').on(table.identifier),
        index('auth_verification_expires_at_idx').on(table.expiresAt),
        pgPolicy('auth_verification_app_all', {
            for: 'all',
            to: appRole,
            using: sql`true`,
            withCheck: sql`true`,
        }),
    ],
);

export const betterAuthDrizzleSchema = {
    user: authUser,
    session: authSession,
    account: authAccount,
    verification: authVerification,
} as const;
