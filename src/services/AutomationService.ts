import { createAdminClient } from '../lib/supabase/admin';
import type { Automation, AutomationExecution, EmailTemplate } from '../types/automation';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
function isUuid(value: unknown): value is string {
    return typeof value === 'string' && UUID.test(value);
}
function isRevision(value: unknown): value is string {
    return typeof value === 'string' && HASH.test(value);
}
function isConfig(value: unknown): boolean {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}
class AutomationServiceError extends Error {}
function count(value:unknown) {
    if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0) throw new AutomationServiceError('Contador de automação inválido.');
    return value;
}
function mapRule(row:any,org:string):Automation {
    // PostgreSQL projects UUIDs in canonical lowercase regardless of input case.
    if (isUuid(org)) org = org.toLowerCase();
    if(!row||row.organization_id!==org||!isUuid(row.id)||typeof row.name!=='string'||
        typeof row.enabled!=='boolean'||!['ready','legacy','invalid'].includes(row.runtime_state)||
        !isRevision(row.revision)||typeof row.trigger?.type!=='string'||!Array.isArray(row.actions)||!Array.isArray(row.conditions))
        throw new AutomationServiceError('Resposta de automação inválida.');
    if (row.runtime_state === 'ready' && row.actions.some((action: any) =>
        action?.type !== 'create_task' || !isConfig(action.config))) {
        throw new AutomationServiceError('Resposta de automação inválida.');
    }
    const executionCount=count(row.execution_count),successCount=count(row.success_count),
        failureCount=count(row.failure_count),skippedCount=count(row.skipped_count);
    if(executionCount!==successCount+failureCount+skippedCount) throw new AutomationServiceError('Histórico inconsistente.');
    return {id:row.id,name:row.name,description:row.description??'',category:row.category,
        enabled:row.enabled,runtimeState:row.runtime_state,revision:row.revision,
        trigger:{type:row.trigger.type,config:row.trigger.config??{}},conditions:row.conditions,
        actions:row.actions.filter((a:any)=>a&&typeof a.type==='string').map((a:any)=>({...a,config:isConfig(a.config)?a.config:{}})),
        createdBy:row.created_by??'',createdAt:row.created_at??'',updatedAt:row.updated_at??'',
        lastRun:row.last_run_at??undefined,executionCount,successCount,failureCount,skippedCount};
}
function payload(rule:Partial<Automation>) {
    // Explicit definition fields only. Identity, counters and activation are server-owned.
    return {name:rule.name,description:rule.description??'',category:rule.category??'custom',
        trigger:rule.trigger,conditions:rule.conditions??[],actions:rule.actions};
}
// Compare JSON values as PostgreSQL jsonb does: object key order is immaterial,
// while array order and all persisted values remain significant.
function sameJson(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    if (Array.isArray(left) || Array.isArray(right))
        return Array.isArray(left) && Array.isArray(right) && left.length === right.length &&
            left.every((value, index) => sameJson(value, right[index]));
    if (!isConfig(left) || !isConfig(right)) return false;
    const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
    const keys = Object.keys(a);
    return keys.length === Object.keys(b).length && keys.every(key => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}
function matchesDefinition(row: any, fields: unknown): boolean {
    // Match the JSON actually sent to PostgREST (including omission of undefined).
    const submitted = JSON.parse(JSON.stringify(fields));
    return typeof submitted.name === 'string' && row.name === submitted.name.replace(/^ +| +(?![\s\S])/g, '') &&
        row.description === submitted.description && row.category === submitted.category &&
        sameJson(row.trigger, submitted.trigger) && sameJson(row.conditions, submitted.conditions) &&
        sameJson(row.actions, submitted.actions);
}
const reasons:Record<string,string>={
    invalid_definition:'Definição incompatível.',activation_actor_inactive:'Responsável pela ativação sem autorização ativa.',
    owner_unavailable:'Oportunidade sem responsável comercial ativo.',
    condition_not_met:'Condições do fluxo não atendidas pelo evento.',pending_prior_task:'Tarefa anterior do mesmo fluxo ainda pendente.',invalid_account:'Vínculo da empresa inválido.',
    task_write_failed:'Não foi possível gravar todas as tarefas.'
};
export class AutomationService {
    static async getWorkspace(userId:string,organizationId:string) {
        const {data,error}=await createAdminClient().rpc('crm_read_automations',{p_org:organizationId,p_actor:userId,p_id:null});
        if(error||data?.success!==true||!Array.isArray(data.automations)||data.count!==data.automations.length||
            typeof data.can_manage!=='boolean') throw new Error(commercialRpcError(error,'Não foi possível consultar os fluxos.'));
        const automations=data.automations.map((r:unknown)=>mapRule(r,organizationId)) as Automation[];
        if(new Set(automations.map(a=>a.id)).size!==automations.length) throw new Error('Lista de automações inconsistente.');
        return {automations,canManage:data.can_manage as boolean};
    }
    static async getAutomations(userId:string,organizationId:string):Promise<Automation[]> {
        return (await this.getWorkspace(userId,organizationId)).automations;
    }
    static async getHistory(userId:string,organizationId:string,id:string) {
        if(!isUuid(id)) throw new Error('Automação inválida.');
        const canonicalId = id.toLowerCase();
        const client = createAdminClient();
        // The RPC reads the page before projecting counts. A runtime commit
        // between those reads can leave the first page short of the total.
        for (let attempt = 0; attempt < 2; attempt++) {
            const {data,error}=await client.rpc('crm_read_automations',{p_org:organizationId,p_actor:userId,p_id:canonicalId});
            if(error||data?.success!==true||data.automation?.id!==canonicalId||!Array.isArray(data.history))
                throw new Error(commercialRpcError(error,'Não foi possível consultar o histórico.'));
            const automation=mapRule(data.automation,organizationId);
            const expectedLength = Math.min(100, automation.executionCount);
            if (data.history.length > expectedLength) throw new Error('Histórico inconsistente.');
            const history = this.mapHistory(data.history, canonicalId);
            const totals = {success: automation.successCount, failed: automation.failureCount, skipped: automation.skippedCount};
            for (const execution of history) {
                if (--totals[execution.status] < 0) throw new Error('Histórico inconsistente.');
            }
            // Even a full 100-row page can predate the projected counters: a
            // new execution may commit between the RPC's two SELECTs. Both
            // timestamps are serialized by PostgreSQL from the same column, so
            // compare the strings without losing sub-millisecond precision.
            const latestMatches = !automation.lastRun || history[0]?.executedAt === automation.lastRun;
            if (history.length === expectedLength && latestMatches) return {automation,history};
        }
        throw new Error('Histórico inconsistente.');
    }
    private static mapHistory(rows: unknown[], canonicalId: string): AutomationExecution[] {
        const history:AutomationExecution[]=rows.map((r:any)=>{
            if(!isUuid(r?.id)||!['success','failed','skipped'].includes(r.status)||
                !['deal_created','deal_moved','time_based'].includes(r.trigger)||typeof r.executed_at!=='string')
                throw new Error('Execução inválida.');
            if(r.trigger==='time_based'&&(typeof r.scheduled_for!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.scheduled_for))) throw new Error('Data programada inválida.');
            const actionCount=count(r.action_count);
            const successful = r.status === 'success';
            if (successful !== (actionCount > 0)
                || (successful ? r.reason !== null : typeof r.reason !== 'string'))
                throw new Error('Recibo de execução inválido.');
            const reason = Object.hasOwn(reasons, r.reason) ? reasons[r.reason] : 'Execução não concluída.';
            return {id:r.id,automationId:canonicalId,executedAt:r.executed_at,status:r.status,trigger:r.trigger,
                actions:[],actionCount,scheduledFor:r.trigger==='time_based'?r.scheduled_for:undefined,error:successful ? undefined : reason};
        });
        if(new Set(history.map(r=>r.id)).size!==history.length)
            throw new Error('Histórico inconsistente.');
        return history;
    }
    private static async mutate(userId:string,organizationId:string,mode:'create'|'update'|'toggle'|'delete',
        id:string|null,revision:string|null,fields:unknown) {
        try{
            if(mode!=='create'&&(!isUuid(id)||!isRevision(revision))) throw new AutomationServiceError('Atualize o fluxo antes de continuar.');
            const canonicalId = id?.toLowerCase() ?? null;
            const {data,error}=await createAdminClient().rpc('crm_mutate_automation',{
                p_org:organizationId,p_actor:userId,p_mode:mode,p_id:canonicalId,p_revision:revision,p_fields:fields
            });
            if(error||data?.success!==true||!isUuid(data.id)||(canonicalId&&data.id!==canonicalId))
                throw new AutomationServiceError(commercialRpcError(error,'Gravação da automação não confirmada.'));
            if(mode==='delete'){
                if(data.deleted!==true) throw new AutomationServiceError('Exclusão não confirmada.');
                return {success:true as const};
            }
            const automation=mapRule(data.automation,organizationId);
            if(automation.id!==data.id||(mode==='create'||mode==='update')&&
                (automation.enabled||automation.runtimeState!=='ready'||!matchesDefinition(data.automation,fields))||
                mode==='toggle'&&automation.enabled!==(fields as {enabled:boolean}).enabled) throw new AutomationServiceError('Estado da automação não confirmado.');
            return {success:true as const,data:automation};
        }catch(error){
            return {success:false as const,error:error instanceof AutomationServiceError?error.message:'Não foi possível salvar o fluxo.'};
        }
    }
    static async createAutomation(userId:string,organizationId:string,rule:Partial<Automation>){
        return this.mutate(userId,organizationId,'create',null,null,payload(rule));
    }
    static async updateAutomation(userId:string,id:string,organizationId:string,rule:Partial<Automation>){
        return this.mutate(userId,organizationId,'update',id,rule.revision??null,payload(rule));
    }
    static async toggleAutomation(userId:string,id:string,organizationId:string,enabled:boolean,revision:string){
        return this.mutate(userId,organizationId,'toggle',id,revision,{enabled});
    }
    static async deleteAutomation(userId:string,id:string,organizationId:string,revision:string){
        return this.mutate(userId,organizationId,'delete',id,revision,{});
    }
    static async getTemplates(userId:string,organizationId:string):Promise<EmailTemplate[]>{
        await this.getWorkspace(userId,organizationId);
        const {data,error}=await createAdminClient().from('email_templates').select('*').eq('organization_id',organizationId).order('name');
        if(error||!data) throw new Error('Não foi possível consultar os modelos.');
        return data;
    }
}
