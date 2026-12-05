const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const milestones=['first_response','update','resolution'];
const isDate=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
export async function runServiceDeskEscalations(db,{organizationId,actorId,recipientId,limit=25,apply=false}){
    if(![organizationId,actorId,recipientId].every(x=>uuid.test(x||''))||!Number.isInteger(limit)||limit<1||limit>100||typeof apply!=='boolean')throw Error('CRM_SD_ESCALATION_ARGUMENTS');
    const {data:plan,error}=await db.rpc('crm_sd_plan_escalations',{p_organization:organizationId,p_actor:actorId,p_recipient:recipientId,p_limit:limit});
    if(error||plan?.success!==true||plan.recipient_id!==recipientId||!Array.isArray(plan.items)||plan.count!==plan.items.length||plan.count>limit||typeof plan.has_more!=='boolean'||
       plan.items.some(x=>!uuid.test(x?.ticket_id||'')||!milestones.includes(x?.milestone)||!isDate(x?.due_at))||
       new Set(plan.items.map(x=>x.ticket_id+':'+x.milestone)).size!==plan.count)throw Error('CRM_SD_ESCALATION_PLAN_UNCONFIRMED');
    const summary={mode:apply?'apply':'report',planned:plan.count,hasMore:plan.has_more,recorded:0,replayed:0,deferred:0,unconfirmed:0};
    if(!apply)return summary;
    for(const item of plan.items){
        try{
            const {data:r,error}=await db.rpc('crm_sd_execute_escalation',{p_organization:organizationId,p_actor:actorId,p_recipient:recipientId,p_ticket:item.ticket_id,p_milestone:item.milestone,p_due_at:item.due_at});
            if(error||r?.success!==true||r.ticket_id!==item.ticket_id||r.milestone!==item.milestone||
               typeof r.replayed!=='boolean'||!['recorded','deferred'].includes(r.status)||!uuid.test(r.recipient_id||'')||
               (!r.replayed&&r.recipient_id!==recipientId)||
               (r.status==='recorded'?!uuid.test(r.id||''):r.id!==null||r.replayed))throw Error('CRM_SD_ESCALATION_RECEIPT_UNCONFIRMED');
            if(r.status==='deferred')summary.deferred++;
            else if(r.replayed)summary.replayed++;
            else summary.recorded++;
        }catch{summary.unconfirmed++;}
    }
    return summary;
}
