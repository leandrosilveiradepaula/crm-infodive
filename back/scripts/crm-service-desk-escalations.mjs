// Read-only preview by default; no timer, external delivery or hosted execution enabled.
import {createClient} from '@supabase/supabase-js';
import {runServiceDeskEscalations} from './lib/service-desk-escalations.mjs';
const e=process.env;
try{
    const args=process.argv.slice(2);
    if(args.length>1||args.some(x=>x!=='--apply'))throw Error('ARGUMENT_INVALID');
    const apply=args[0]==='--apply';
    const target=new URL(e.CRM_SD_ESCALATION_TARGET_URL||'');
    if(target.href!==new URL(e.NEXT_PUBLIC_SUPABASE_URL||'').href||target.username||target.password||
        target.search||target.hash||target.pathname!=='/'||
        !(target.protocol==='https:'||(target.protocol==='http:'&&target.hostname==='127.0.0.1'&&target.port==='54321'))||
        !e.SUPABASE_SERVICE_ROLE_KEY)throw Error('TARGET_INVALID');
    if(apply&&e.CRM_SD_ESCALATION_ALLOW_APPLY!=='true')throw Error('APPLY_NOT_AUTHORIZED');
    const db=createClient(target.origin,e.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const result=await runServiceDeskEscalations(db,{organizationId:e.CRM_SD_ESCALATION_ORG,actorId:e.CRM_SD_ESCALATION_ACTOR,recipientId:e.CRM_SD_ESCALATION_RECIPIENT,limit:Number(e.CRM_SD_ESCALATION_LIMIT||25),apply});
    console.log(JSON.stringify({status:result.unconfirmed?'PARTIAL':'PASS',...result}));
    if(result.unconfirmed)process.exitCode=1;
}catch{console.error('CRM_SD_ESCALATION=FAILED_OR_NOT_AUTHORIZED');process.exitCode=1;}
