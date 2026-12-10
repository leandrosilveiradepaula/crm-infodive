import {
    getUsersWithGoals,
    updateUserGoals,
    getScenarios,
    saveScenario,
    deleteScenario,
    applyScenarioToGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
} from '../services/GoalsCommissionsService';
import { createDomainRpcHandler } from './rpc-handler';

export {
    getUsersWithGoals,
    updateUserGoals,
    getScenarios,
    saveScenario,
    deleteScenario,
    applyScenarioToGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
};

export const handleGoalsApi = createDomainRpcHandler('goals', {
    getUsersWithGoals,
    updateUserGoals,
    getScenarios,
    saveScenario,
    deleteScenario,
    applyScenarioToGoals,
    getCommissionDeals,
    updateDealCommissionStatus,
});
