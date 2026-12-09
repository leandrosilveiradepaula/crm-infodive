import { createAdminClient } from '../lib/supabase/admin';
import type { Automation, AutomationExecution } from '../contracts/automation';
import { commercialRpcError } from '../lib/commercial-rpc-errors';

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HASH=/^[a-f0-9]{64}$/;
function count(value:unknown) {
    if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0) throw new Error('Contador de automação inválido.');
    return value;
}
function asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : null;
}
const TIME_BASED_UNAVAILABLE_ERROR = 'Automação por tempo não está disponível nesta versão.';
const UNSUPPORTED_DEFINITION_ERROR = 'Gatilho ou ação de automação não suportado nesta versão.';
const SUPPORTED_TRIGGERS = new Set(['deal_created', 'deal_moved']);
const SUPPORTED_ACTIONS = new Set(['create_task']);

function isTimeBasedTrigger(trigger: unknown): boolean {
    const record = asRecord(trigger);
    return record?.type === 'time_based';
}

function unsupportedRuleError(trigger: unknown, actions: unknown): string | null {
    if (isTimeBasedTrigger(trigger)) return TIME_BASED_UNAVAILABLE_ERROR;
    const triggerRecord = asRecord(trigger);
    if (!triggerRecord || typeof triggerRecord.type !== 'string' || !SUPPORTED_TRIGGERS.has(triggerRecord.type)) {
        return UNSUPPORTED_DEFINITION_ERROR;
    }
    if (!Array.isArray(actions) || actions.length === 0) {
        return UNSUPPORTED_DEFINITION_ERROR;
    }
    for (const action of actions) {
        const actionRecord = asRecord(action);
        if (!actionRecord || typeof actionRecord.type !== 'string' || !SUPPORTED_ACTIONS.has(actionRecord.type)) {
            return UNSUPPORTED_DEFINITION_ERROR;
        }
    }
    return null;
}

function mapRule(raw:unknown,org:string):Automation {
    const row=asRecord(raw);
    const trigger=asRecord(row?.trigger);
    if(!row||row.organization_id!==org||typeof row.id!=='string'||!UUID.test(row.id)||typeof row.name!=='string'||
        typeof row.enabled!=='boolean'||(row.runtime_state!=='ready'&&row.runtime_state!=='legacy'&&row.runtime_state!=='invalid')||
        typeof row.revision!=='string'||!HASH.test(row.revision)||!trigger||typeof trigger.type!=='string'||!Array.isArray(row.actions)||!Array.isArray(row.conditions))
        throw new Error('Resposta de automação inválida.');
    const executionCount=count(row.execution_count),successCount=count(row.success_count),
        failureCount=count(row.failure_count),skippedCount=count(row.skipped_count);
    if(executionCount!==successCount+failureCount+skippedCount) throw new Error('Histórico inconsistente.');
    const actions=row.actions
        .map((item)=>asRecord(item))
        .filter((a): a is Record<string, unknown> => Boolean(a && typeof a.type === 'string'))
        .map((a)=>({...a,config:asRecord(a.config)??{}})) as unknown as Automation['actions'];
    const runtimeState =
        !SUPPORTED_TRIGGERS.has(trigger.type) || actions.some((a) => !SUPPORTED_ACTIONS.has(a.type))
            ? 'legacy'
            : row.runtime_state;
    return {id:row.id,name:row.name,description:typeof row.description==='string'?row.description:'',
        category:row.category as Automation['category'],
        enabled:row.enabled,runtimeState,revision:row.revision,
        trigger:{type:trigger.type as Automation['trigger']['type'],config:(asRecord(trigger.config)??{}) as Automation['trigger']['config']},
        conditions:row.conditions as Automation['conditions'],
        actions,
        createdBy:typeof row.created_by==='string'?row.created_by:'',
        createdAt:typeof row.created_at==='string'?row.created_at:'',
        updatedAt:typeof row.updated_at==='string'?row.updated_at:'',
        lastRun:typeof row.last_run_at==='string'?row.last_run_at:undefined,
        executionCount,successCount,failureCount,skippedCount};
}
function payload(rule:Partial<Automation>) {
    // Explicit definition fields only. Identity, counters and activation are server-owned.
    return {name:rule.name,description:rule.description??'',category:rule.category??'custom',
        trigger:rule.trigger,conditions:rule.conditions??[],actions:rule.actions};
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
        if(!UUID.test(id)) throw new Error('Automação inválida.');
        const {data,error}=await createAdminClient().rpc('crm_read_automations',{p_org:organizationId,p_actor:userId,p_id:id});
        const automationRow=asRecord(data?.automation);
        if(error||data?.success!==true||automationRow?.id!==id||!Array.isArray(data.history))
            throw new Error(commercialRpcError(error,'Não foi possível consultar o histórico.'));
        const automation=mapRule(automationRow,organizationId);
        const history:AutomationExecution[]=data.history.map((item:unknown)=>{
            const r=asRecord(item);
            if(!r||typeof r.id!=='string'||!UUID.test(r.id)||(r.status!=='success'&&r.status!=='failed'&&r.status!=='skipped')||
                (r.trigger!=='deal_created'&&r.trigger!=='deal_moved')||typeof r.executed_at!=='string')
                throw new Error('Execução inválida.');
            const actionCount=count(r.action_count);
            if((r.status==='success')!==(actionCount>0)|| (r.status==='success'&&r.reason!==null))
                throw new Error('Recibo de execução inválido.');
            const reasonKey=typeof r.reason==='string'?r.reason:null;
            return {id:r.id,automationId:id,executedAt:r.executed_at,status:r.status,trigger:r.trigger,
                actions:[],actionCount,
                error:reasonKey?reasons[reasonKey]??'Execução não concluída.':undefined};
        });
        if(history.length>100||history.length>automation.executionCount||new Set(history.map(r=>r.id)).size!==history.length)
            throw new Error('Histórico inconsistente.');
        return {automation,history};
    }
    private static async mutate(userId:string,organizationId:string,mode:'create'|'update'|'toggle'|'delete',
        id:string|null,revision:string|null,fields:unknown) {
        try{
            if(mode!=='create'&&(!id||!UUID.test(id)||!revision||!HASH.test(revision))) throw new Error('Atualize o fluxo antes de continuar.');
            const {data,error}=await createAdminClient().rpc('crm_mutate_automation',{
                p_org:organizationId,p_actor:userId,p_mode:mode,p_id:id,p_revision:revision,p_fields:fields
            });
            if(error||data?.success!==true||typeof data.id!=='string'||!UUID.test(data.id)||(id&&data.id!==id))
                throw new Error(commercialRpcError(error,'Gravação da automação não confirmada.'));
            if(mode==='delete'){
                if(data.deleted!==true) throw new Error('Exclusão não confirmada.');
                return {success:true as const};
            }
            const automation=mapRule(data.automation,organizationId);
            if(automation.id!==data.id||(mode==='create'||mode==='update')&&(automation.enabled||automation.runtimeState!=='ready')||
                mode==='toggle'&&automation.enabled!==(fields as {enabled:boolean}).enabled) throw new Error('Estado da automação não confirmado.');
            return {success:true as const,data:automation};
        }catch(error){
            return {success:false as const,error:error instanceof Error?error.message:'Não foi possível salvar o fluxo.'};
        }
    }
    static async createAutomation(userId:string,organizationId:string,rule:Partial<Automation>){
        const unsupported=unsupportedRuleError(rule.trigger,rule.actions);
        if(unsupported) return {success:false as const,error:unsupported};
        return this.mutate(userId,organizationId,'create',null,null,payload(rule));
    }
    static async updateAutomation(userId:string,id:string,organizationId:string,rule:Partial<Automation>){
        const unsupported=unsupportedRuleError(rule.trigger,rule.actions);
        if(unsupported) return {success:false as const,error:unsupported};
        return this.mutate(userId,organizationId,'update',id,rule.revision??null,payload(rule));
    }
    static async toggleAutomation(userId:string,id:string,organizationId:string,enabled:boolean,revision:string){
        if(!id||!UUID.test(id)||!revision||!HASH.test(revision)){
            return {success:false as const,error:'Atualize o fluxo antes de continuar.'};
        }
        if(enabled){
            const {data,error}=await createAdminClient().rpc('crm_read_automations',{p_org:organizationId,p_actor:userId,p_id:id});
            const automationRow=asRecord(data?.automation);
            if(error||data?.success!==true||automationRow?.id!==id){
                return {success:false as const,error:commercialRpcError(error,'Não foi possível consultar o fluxo.')};
            }
            const unsupported=unsupportedRuleError(automationRow.trigger,automationRow.actions);
            if(unsupported){
                return {success:false as const,error:unsupported};
            }
        }
        return this.mutate(userId,organizationId,'toggle',id,revision,{enabled});
    }
    static async deleteAutomation(userId:string,id:string,organizationId:string,revision:string){
        return this.mutate(userId,organizationId,'delete',id,revision,{});
    }
}
