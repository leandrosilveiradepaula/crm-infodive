import { createDomainRpcHandler } from './rpc-handler';
import type { Contract } from '../contracts/contract';
import { requireSessionContext } from '../lib/auth-server';
import { ContractService } from '../services/ContractService';

export async function getContractWorkspace() {
    const { userId, organizationId } = await requireSessionContext();
    return ContractService.getWorkspace(userId, organizationId);
}

export async function getContracts(): Promise<Contract[]> {
    return (await getContractWorkspace()).contracts;
}

export async function getContract(id: string) {
    const { userId, organizationId } = await requireSessionContext();
    return ContractService.getContract(userId, organizationId, id);
}

function failure(error: unknown) {
    return {
        success: false as const,
        error: error instanceof Error ? error.message : 'Não foi possível processar o contrato.',
    };
}

export async function createContract(contract: Partial<Contract>) {
    try {
        const { userId, organizationId } = await requireSessionContext();
        const data = await ContractService.createContract(userId, organizationId, contract);
        return { success: true as const, data };
    } catch (error) {
        return failure(error);
    }
}

export async function updateContract(id: string, updates: Partial<Contract>, version: string) {
    try {
        const { userId, organizationId } = await requireSessionContext();
        const data = await ContractService.updateContract(userId, organizationId, id, version, updates);
        return { success: true as const, data };
    } catch (error) {
        return failure(error);
    }
}

export async function deleteContract(id: string, version: string) {
    try {
        const { userId, organizationId } = await requireSessionContext();
        await ContractService.deleteContract(userId, organizationId, id, version);
        return { success: true as const };
    } catch (error) {
        return failure(error);
    }
}

export async function acceptContract(id: string, version: string, confirmed: boolean) {
    try {
        const { userId, organizationId } = await requireSessionContext();
        const data = await ContractService.acceptContract(userId, organizationId, id, version, confirmed);
        return { success: true as const, data };
    } catch (error) {
        return failure(error);
    }
}

export const handleContractsApi = createDomainRpcHandler('contracts', {
    getContractWorkspace,
    getContracts,
    getContract,
    createContract,
    updateContract,
    deleteContract,
    acceptContract,
});
