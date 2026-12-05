import type { DealRoom } from '@crm/back/contracts/deal-room';
import { callDomainApi } from './rpc-client';

const ENDPOINT = '/api/crm/deal-room';

export type { DealRoom };

export async function getOrCreateDealRoom(
    dealId: string,
): Promise<{ success: true; data: DealRoom } | { success: false; error?: string }> {
    return callDomainApi(ENDPOINT, 'getOrCreateDealRoom', [dealId]);
}
