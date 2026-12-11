import { Pool } from 'pg';
import type { SignatureImageType, SignatureMethod } from '../contracts/proposal-signature';
import { parsePublicLinkEnv } from '../lib/env';
import { logOperationalError } from '../lib/operational-telemetry';

export interface PublicSignature {
    signer_name: string;
    signer_email: string;
    signer_company: string;
    signer_title: string;
    signature_type: SignatureMethod;
    content_type: SignatureImageType;
    signer_ip: string | null;
    user_agent: string;
}

/** AD-12: a pool of its own, as crm_public, that can only call the public link functions. */
export function createPublicLinkDatabase(options: { env?: Record<string, string | undefined> } = {}) {
    const pool = new Pool({ connectionString: parsePublicLinkEnv(options.env).DATABASE_URL_PUBLIC, max: 3 });
    pool.on('error', (error: Error) => logOperationalError('db.public_pool', error));
    return {
        async readProposalLink(token: string): Promise<unknown> {
            const result = await pool.query<{ result: unknown }>('SELECT public.read_proposal_link($1) AS result', [token]);
            return result.rows[0]?.result;
        },
        async signProposalLink(token: string, signature: PublicSignature, image: Buffer): Promise<unknown> {
            const result = await pool.query<{ result: unknown }>('SELECT public.sign_proposal_link($1, $2::jsonb, $3) AS result',
                [token, JSON.stringify(signature), image]);
            return result.rows[0]?.result;
        },
        close: () => pool.end(),
    };
}

let publicDatabase: ReturnType<typeof createPublicLinkDatabase> | undefined;

const shared = () => (publicDatabase ??= createPublicLinkDatabase());

export function readProposalLink(token: string): Promise<unknown> {
    return shared().readProposalLink(token);
}

export function signProposalLink(token: string, signature: PublicSignature, image: Buffer): Promise<unknown> {
    return shared().signProposalLink(token, signature, image);
}
