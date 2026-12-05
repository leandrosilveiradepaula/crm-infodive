import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../../contracts/database';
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

/**
 * Creates a Supabase client scoped by RLS using the public anon key and,
 * when provided, the caller's JWT bearer token.
 */
export function getUserScopedDb(accessToken?: string): SupabaseClient<Database> {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY;

    if (!supabaseUrl || !anonKey) {
        throw new Error('Supabase public URL or anon key is not set in environment variables.');
    }

    const trimmedToken = accessToken?.trim();
    const headers: Record<string, string> = {};
    if (trimmedToken) {
        headers.Authorization = `Bearer ${trimmedToken}`;
    }

    return createClient<Database>(supabaseUrl, anonKey, {
        auth: {
            persistSession: false,
            autoRefreshToken: false,
        },
        ...(Object.keys(headers).length > 0 ? { global: { headers } } : {}),
    });
}
