'use server';
import { revalidatePath } from 'next/cache';
import type { Automation,EmailTemplate } from '../../../types/automation';
import { requireSessionContext } from '../../../lib/auth-server';
import { AutomationService } from '../../../services/AutomationService';
export async function getAutomationWorkspace(){
    const {userId,organizationId}=await requireSessionContext();
    return AutomationService.getWorkspace(userId,organizationId);
}
export async function getAutomations():Promise<Automation[]>{
    return (await getAutomationWorkspace()).automations;
}
export async function getAutomationHistory(id:string){
    const {userId,organizationId}=await requireSessionContext();
    return AutomationService.getHistory(userId,organizationId,id);
}
export async function createAutomation(automation:Partial<Automation>){
    try {
        const {userId,organizationId}=await requireSessionContext();
        const result=await AutomationService.createAutomation(userId,organizationId,automation);
        if(result.success) revalidatePath('/automations');
        return result;
    } catch {
        return {success:false as const,error:'Não foi possível salvar o fluxo.'};
    }
}
export async function updateAutomation(id:string,automation:Partial<Automation>){
    try {
        const {userId,organizationId}=await requireSessionContext();
        const result=await AutomationService.updateAutomation(userId,id,organizationId,automation);
        if(result.success) revalidatePath('/automations');
        return result;
    } catch {
        return {success:false as const,error:'Não foi possível salvar o fluxo.'};
    }
}
export async function toggleAutomation(id:string,enabled:boolean,revision:string){
    try {
        const {userId,organizationId}=await requireSessionContext();
        const result=await AutomationService.toggleAutomation(userId,id,organizationId,enabled,revision);
        if(result.success) revalidatePath('/automations');
        return result;
    } catch {
        return {success:false as const,error:'Não foi possível salvar o fluxo.'};
    }
}
export async function deleteAutomation(id:string,revision:string){
    try {
        const {userId,organizationId}=await requireSessionContext();
        const result=await AutomationService.deleteAutomation(userId,id,organizationId,revision);
        if(result.success) revalidatePath('/automations');
        return result;
    } catch {
        return {success:false as const,error:'Não foi possível salvar o fluxo.'};
    }
}
export async function getTemplates():Promise<EmailTemplate[]>{
    const {userId,organizationId}=await requireSessionContext();
    return AutomationService.getTemplates(userId,organizationId);
}
