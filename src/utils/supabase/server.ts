import { createServerClient } from '@supabase/ssr';
import { getRequestContext } from '../../lib/request-context';
import type { Database } from '../../contracts/database';

export async function createClient() {
    const ctx = getRequestContext();

    return createServerClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return ctx.getAllCookies();
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value, options }) =>
                        ctx.setCookie(name, value, {
                            ...options,
                            path: options.path || '/',
                            secure: process.env.NODE_ENV === 'production',
                        })
                    );
                },
            },
        }
    );
}
