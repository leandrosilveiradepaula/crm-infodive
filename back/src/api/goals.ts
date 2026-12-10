import {
    getUsersWithGoals,
    updateUserGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
} from '../services/GoalsCommissionsService';
import { createDomainRpcHandler } from './rpc-handler';

export {
    getUsersWithGoals,
    updateUserGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
};

export const handleGoalsApi = createDomainRpcHandler('goals', {
    getUsersWithGoals,
    updateUserGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
});
