'use server';
import {requirePermission} from '@/lib/server-authorization';
import {requireAuditedAdminAction} from '@/lib/admin-audit';
import {listIntegrations,listApiKeys,listWebhooks,mutateRegistration,normalizeWebhookDraft} from '../../../lib/integration-registration';
import {revalidatePath} from 'next/cache';
import type {WebhookDraftInput} from '@/types/integration';
export async function getIntegrations(){return listIntegrations(await requirePermission('integrations:manage'));}
export async function getApiKeys(){return listApiKeys(await requirePermission('integrations:manage'));}
export async function getWebhooks(){return listWebhooks(await requirePermission('integrations:manage'));}
export async function toggleIntegrationStatus(id:string,currentStatus:string){
    const ctx=await requireAuditedAdminAction('integrations.toggle');
    if(!['connected','error'].includes(currentStatus))throw Error('Conexão externa ainda não suportada neste cadastro.');
    const receipt=await mutateRegistration(ctx,'integration','disconnect',id,{expected_status:currentStatus},'disconnected');
    revalidatePath('/integrations');return receipt;
}
export async function createApiKey(_name:string){
    await requireAuditedAdminAction('integrations.apikey.create');
    throw Error('Emissão indisponível: nenhum endpoint de API foi habilitado para estas chaves.');
}
export async function revokeApiKey(id:string){
    const ctx=await requireAuditedAdminAction('integrations.apikey.revoke');
    const receipt=await mutateRegistration(ctx,'api_key','revoke',id,{},'revoked');
    revalidatePath('/integrations');return receipt;
}
export async function deleteApiKey(_id:string){
    await requireAuditedAdminAction('integrations.apikey.delete');
    throw Error('Registro legado preservado. A exclusão permanente não está habilitada.');
}
export async function createWebhook(input:WebhookDraftInput){
    const ctx=await requireAuditedAdminAction('integrations.webhook.create');
    if(input?.status!==undefined&&input.status!=='inactive')throw Error('O webhook deve ser registrado pausado.');
    const fields=normalizeWebhookDraft(input);
    const receipt=await mutateRegistration(ctx,'webhook','create_draft',null,fields,'inactive');
    revalidatePath('/integrations');return receipt;
}
export async function pauseWebhook(id:string){
    const ctx=await requireAuditedAdminAction('integrations.webhook.pause');
    const receipt=await mutateRegistration(ctx,'webhook','pause',id,{},'inactive');
    revalidatePath('/integrations');return receipt;
}
export async function deleteWebhook(id:string){
    const ctx=await requireAuditedAdminAction('integrations.webhook.delete');
    const receipt=await mutateRegistration(ctx,'webhook','delete_draft',id,{},'deleted');
    revalidatePath('/integrations');return receipt;
}
