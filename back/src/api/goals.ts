import { getUsersWithGoals, updateUserGoals } from '../services/GoalsCommissionsService';
import { createDomainRpcHandler } from './rpc-handler';

export { getUsersWithGoals, updateUserGoals };

export const handleGoalsApi = createDomainRpcHandler('goals', {
    getUsersWithGoals,
    updateUserGoals,
});
