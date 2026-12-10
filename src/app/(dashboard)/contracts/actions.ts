'use server';

import { requireSessionContext } from '../../../lib/auth-server';
import { ContractService, ContractServiceError } from '../../../services/ContractService';
import { revalidatePath } from 'next/cache';
import type { Contract } from '../../../types/contract';

export async function getContractWorkspace() {
    try {
        const {userId,organizationId}=await requireSessionContext();
        return await ContractService.getWorkspace(userId,organizationId);
    } catch(error) {
        throw new Error(safeMessage(error, 'Não foi possível carregar os contratos.'));
    }
}
export async function getContracts(): Promise<Contract[]> {
    return (await getContractWorkspace()).contracts;
}
export async function getContract(id:string) {
    try {
        const {userId,organizationId}=await requireSessionContext();
        return await ContractService.getContract(userId,organizationId,id);
    } catch(error) {
        throw new Error(safeMessage(error, 'Não foi possível abrir o contrato.'));
    }
}
function safeMessage(error:unknown, fallback:string) {
    return error instanceof ContractServiceError ? error.message : fallback;
}
function failure(error:unknown) {
    return {success:false as const,error:safeMessage(error, 'Não foi possível processar o contrato.')};
}
export async function createContract(contract:Partial<Contract>) {
    try {
        const {userId,organizationId}=await requireSessionContext();
        const data=await ContractService.createContract(userId,organizationId,contract);
        revalidatePath('/contracts');
        return {success:true as const,data};
    } catch(error) {return failure(error);}
}
export async function updateContract(id:string,updates:Partial<Contract>,version:string) {
    try {
        const {userId,organizationId}=await requireSessionContext();
        const data=await ContractService.updateContract(userId,organizationId,id,version,updates);
        revalidatePath('/contracts');
        return {success:true as const,data};
    } catch(error) {return failure(error);}
}
export async function deleteContract(id:string,version:string) {
    try {
        const {userId,organizationId}=await requireSessionContext();
        await ContractService.deleteContract(userId,organizationId,id,version);
        revalidatePath('/contracts');
        return {success:true as const};
    } catch(error) {return failure(error);}
}
export async function acceptContract(id:string,version:string,confirmed:boolean) {
    try {
        const {userId,organizationId}=await requireSessionContext();
        const data=await ContractService.acceptContract(userId,organizationId,id,version,confirmed);
        revalidatePath('/contracts');
        return {success:true as const,data};
    } catch(error) {return failure(error);}
}
