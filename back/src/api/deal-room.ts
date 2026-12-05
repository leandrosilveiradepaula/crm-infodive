import { getOrCreateDealRoom, type DealRoom } from '../services/DealRoomService';
import { createDomainRpcHandler } from './rpc-handler';

export type { DealRoom };

export { getOrCreateDealRoom };

export const handleDealRoomApi = createDomainRpcHandler('deal-room', {
    getOrCreateDealRoom,
});
