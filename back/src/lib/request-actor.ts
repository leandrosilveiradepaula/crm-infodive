import { CrmApiError } from '../contracts/api-rpc';
import type { Actor } from '../db/actor';

/** Story 4.2 connects the verified Better Auth session here. Legacy sessions do not establish a new-DB Actor. */
export async function requireRequestActor(): Promise<Actor> {
    throw new CrmApiError('CRM_UNAUTHENTICATED');
}
