const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const revision=/^[0-9a-f]{64}$/;
const date=/^\d{4}-\d{2}-\d{2}$/;
export async function runScheduledAutomations(db,{organizationId,actorId,limit=25,apply=false}){
    if(!uuid.test(organizationId||'')||!uuid.test(actorId||'')||!Number.isInteger(limit)||limit<1||limit>100||typeof apply!=='boolean')throw Error('CRM_AUTOMATION_ARGUMENTS');
    const {data:plan,error}=await db.rpc('crm_plan_scheduled_automations',{p_org:organizationId,p_actor:actorId,p_limit:limit});
    if(error||plan?.success!==true||!date.test(plan.day||'')||!Array.isArray(plan.items)||plan.count!==plan.items.length||plan.count>limit||typeof plan.has_more!=='boolean'||
       plan.items.some(x=>!uuid.test(x?.automation_id||'')||!uuid.test(x?.deal_id||'')||!revision.test(x?.revision||''))||
       new Set(plan.items.map(x=>x.automation_id+':'+x.deal_id)).size!==plan.count)throw Error('CRM_AUTOMATION_PLAN_UNCONFIRMED');
    const summary={day:plan.day,mode:apply?'apply':'report',planned:plan.count,hasMore:plan.has_more,successful:0,skipped:0,failed:0,deferred:0,replayed:0,unconfirmed:0,tasksCreated:0};
    if(!apply)return summary;
    for(const item of plan.items){
        try{
            const {data:r,error}=await db.rpc('crm_execute_scheduled_automation',{p_org:organizationId,p_actor:actorId,p_id:item.automation_id,p_deal:item.deal_id,p_day:plan.day,p_revision:item.revision});
            if(error||r?.success!==true||r.day!==plan.day||!['success','skipped','failed','deferred'].includes(r.status)||
                typeof r.replayed!=='boolean'||!Number.isSafeInteger(r.action_count)||r.action_count<0||r.action_count>5||
                (r.status==='success'?(r.action_count===0||r.reason!==null):r.action_count!==0||typeof r.reason!=='string')||
                (r.status==='deferred'?(r.receipt_id!==null||r.replayed):!uuid.test(r.receipt_id||'')))throw Error('CRM_AUTOMATION_RECEIPT_UNCONFIRMED');
            if(r.replayed)summary.replayed++;
            if(r.status==='success'){summary.successful++;if(!r.replayed)summary.tasksCreated+=r.action_count;}
            else summary[r.status]++;
        }catch{summary.unconfirmed++;}
    }
    return summary;
}
