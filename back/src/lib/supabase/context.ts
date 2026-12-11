import { createAdminClient } from './admin';

export type AdminDb = ReturnType<typeof createAdminClient>;

/**
 * Returns the service-role Supabase client for privileged server-side queries.
 * Delegates to createAdminClient() so tenant isolation stays explicit and
 * existing unit tests mocking ./admin continue working transparently.
 */
export function getAdminDb(): AdminDb {
    return createAdminClient();
}
