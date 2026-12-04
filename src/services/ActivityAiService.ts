import {createAdminClient} from '../lib/supabase/admin';
import type {AiActivitySuggestion} from '../contracts/ai-suggestion';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const rules=['past_close_date','stagnant_stage'];
export class ActivityAiService {
    static async workspace(userId:string,organizationId:string,dealId?:string,refresh=false){
        if(dealId!==undefined&&!uuid.test(dealId))throw Error('Oportunidade inválida.');
        const {data,error}=await createAdminClient().rpc('crm_activity_recommendations',{
            p_org:organizationId,p_actor:userId,p_deal:dealId??null,p_refresh:refresh});
        if(error||data?.success!==true||data.source!=='commercial_rules_v1'||typeof data.can_manage!=='boolean'||
            !Array.isArray(data.suggestions)||data.count!==data.suggestions.length||data.count>500||
            !Number.isSafeInteger(data.created)||data.created<0||data.created>data.count)
            throw Error('Não foi possível confirmar as recomendações comerciais.');
        const suggestions:AiActivitySuggestion[]=data.suggestions.map((r:any)=>{
            if(!uuid.test(r?.id)||r.organization_id!==organizationId||!uuid.test(r.deal_id)||(dealId&&r.deal_id!==dealId)||
                !rules.includes(r.rule_code)||r.type!=='task'||r.status!=='pending'||!['medium','high'].includes(r.priority)||
                typeof r.title!=='string'||typeof r.description!=='string'||typeof r.reasoning!=='string'||
                typeof r.created_at!=='string'||typeof r.expires_at!=='string')throw Error('Recomendação inválida.');
            return {id:r.id,organizationId:r.organization_id,dealId:r.deal_id,dealTitle:r.deal_title,companyName:r.company,
                type:'task',title:r.title,description:r.description,priority:r.priority,suggestedDueDate:r.suggested_due_date,
                reasoning:r.reasoning,status:'pending',createdAt:r.created_at,expiresAt:r.expires_at};
        });
        if(new Set(suggestions.map(s=>s.id)).size!==suggestions.length)throw Error('Recomendações duplicadas.');
        return {suggestions,created:data.created as number,canManage:data.can_manage as boolean,source:'commercial_rules_v1' as const};
    }
    static async getSuggestions(userId:string,organizationId:string,dealId?:string){
        return (await this.workspace(userId,organizationId,dealId)).suggestions;
    }
    private static async resolve(userId:string,organizationId:string,id:string,action:'accept'|'dismiss'){
        if(!uuid.test(id))throw Error('Recomendação inválida.');
        const {data,error}=await createAdminClient().rpc('crm_resolve_activity_recommendation',{
            p_org:organizationId,p_actor:userId,p_id:id,p_action:action});
        if(error||data?.success!==true||data.id!==id||data.status!==(action==='accept'?'accepted':'dismissed')||
            typeof data.replayed!=='boolean'||(action==='accept'&&!uuid.test(data.activity_id)))
            throw Error('Operação não confirmada. Atualize as recomendações antes de repetir.');
        return {success:true as const,id,status:data.status as 'accepted'|'dismissed',activityId:data.activity_id as string|null|undefined,replayed:data.replayed as boolean};
    }
    static async acceptSuggestion(userId:string,organizationId:string,id:string){return this.resolve(userId,organizationId,id,'accept');}
    static async dismissSuggestion(userId:string,organizationId:string,id:string){return this.resolve(userId,organizationId,id,'dismiss');}
}
