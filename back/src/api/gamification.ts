import {
    getLeaderboard,
    type Badge,
    type UserScore,
} from '../services/GamificationService';
import { createDomainRpcHandler } from './rpc-handler';

export type { Badge, UserScore };

export { getLeaderboard };

export const handleGamificationApi = createDomainRpcHandler('gamification', {
    getLeaderboard,
});
