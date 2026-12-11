import { Pool } from 'pg';
import { parsePublicLinkEnv } from '../lib/env';
import { logOperationalError } from '../lib/operational-telemetry';

/** AD-12: a pool of its own, as crm_public, that can only call the public link functions. */
export function createPublicLinkDatabase(options: { env?: Record<string, string | undefined> } = {}) {
    const pool = new Pool({ connectionString: parsePublicLinkEnv(options.env).DATABASE_URL_PUBLIC, max: 3 });
    pool.on('error', (error: Error) => logOperationalError('db.public_pool', error));
    return {
        async readProposalLink(token: string): Promise<unknown> {
            const result = await pool.query<{ result: unknown }>('SELECT public.read_proposal_link($1) AS result', [token]);
            return result.rows[0]?.result;
        },
        close: () => pool.end(),
    };
}

let publicDatabase: ReturnType<typeof createPublicLinkDatabase> | undefined;

export function readProposalLink(token: string): Promise<unknown> {
    return (publicDatabase ??= createPublicLinkDatabase()).readProposalLink(token);
}
