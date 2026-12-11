import { sql } from 'drizzle-orm';
import type { ActorTransaction } from '../db/actor';
import { proposalLinks } from '../db/schema';

export interface NewProposalLink {
    proposal_id: string;
    version: number;
    token_hash: string;
    delivery_forecast: string | null;
}

/** Explicit columns preserve the application's grants; the database sets the expiry. */
export async function insertProposalLink(tx: ActorTransaction, link: NewProposalLink): Promise<string> {
    const result = await tx.execute<{ expires_at: string }>(sql`INSERT INTO ${proposalLinks}
        (proposal_id, version, token_hash, delivery_forecast)
        VALUES (${link.proposal_id}, ${link.version}, ${link.token_hash}, ${link.delivery_forecast}::date)
        RETURNING expires_at`);
    return new Date(result.rows[0].expires_at).toISOString();
}
