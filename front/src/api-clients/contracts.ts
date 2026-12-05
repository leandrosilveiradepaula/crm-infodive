import { callDomainApi } from './rpc-client';
import type { Contract } from '@crm/back/contracts/contract';

const ENDPOINT = '/api/crm/contracts';

export type ContractMutationResult =
    | { success: true; data: Contract }
    | { success: false; error: string };

export type ContractDeleteResult = { success: true } | { success: false; error: string };

export async function getContractWorkspace(): Promise<{
    contracts: Contract[];
    canCreateStandalone: boolean;
}> {
    return callDomainApi<{ contracts: Contract[]; canCreateStandalone: boolean }>(
        ENDPOINT,
        'getContractWorkspace',
    );
}

export async function getContracts(): Promise<Contract[]> {
    return callDomainApi<Contract[]>(ENDPOINT, 'getContracts');
}

export async function getContract(id: string): Promise<Contract> {
    return callDomainApi<Contract>(ENDPOINT, 'getContract', [id]);
}

export async function createContract(
    contract: Partial<Contract>,
): Promise<ContractMutationResult> {
    return callDomainApi<ContractMutationResult>(ENDPOINT, 'createContract', [contract]);
}

export async function updateContract(
    id: string,
    updates: Partial<Contract>,
    version: string,
): Promise<ContractMutationResult> {
    return callDomainApi<ContractMutationResult>(ENDPOINT, 'updateContract', [
        id,
        updates,
        version,
    ]);
}

export async function deleteContract(
    id: string,
    version: string,
): Promise<ContractDeleteResult> {
    return callDomainApi<ContractDeleteResult>(ENDPOINT, 'deleteContract', [id, version]);
}

export async function acceptContract(
    id: string,
    version: string,
    confirmed: boolean,
): Promise<ContractMutationResult> {
    return callDomainApi<ContractMutationResult>(ENDPOINT, 'acceptContract', [
        id,
        version,
        confirmed,
    ]);
}
