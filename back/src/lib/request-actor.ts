import { CrmApiError } from '../contracts/api-rpc';
import type { Actor } from '../db/actor';

export async function requireRequestActor(): Promise<Actor> {
    // Story 4.2 connects the verified Better Auth session to the request Actor.
    throw new CrmApiError('CRM_UNAUTHENTICATED');
}
