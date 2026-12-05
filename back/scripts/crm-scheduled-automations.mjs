// Bounded daily automation operator. Report only unless explicit --apply.
import {createClient} from '@supabase/supabase-js';
import {runScheduledAutomations} from './lib/scheduled-automations.mjs';
const e=process.env;
try {
    const argv=process.argv.slice(2);
    if(argv.length>1||argv.some(x=>x!=='--apply'))throw Error('ARGUMENT_INVALID');
    const apply=argv[0]==='--apply';
    const target=new URL(e.CRM_AUTOMATION_TARGET_URL||'');
    if(target.href!==new URL(e.NEXT_PUBLIC_SUPABASE_URL||'').href||target.username||target.password||
       target.search||target.hash||target.pathname!=='/'||
       !(target.protocol==='https:'||(target.protocol==='http:'&&target.hostname==='127.0.0.1'&&target.port==='54321'))||
       !e.SUPABASE_SERVICE_ROLE_KEY)throw Error('TARGET_INVALID');
    if(apply&&e.CRM_AUTOMATION_ALLOW_APPLY!=='true')throw Error('APPLY_NOT_AUTHORIZED');
    const db=createClient(target.origin,e.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const result=await runScheduledAutomations(db,{organizationId:e.CRM_AUTOMATION_ORG,actorId:e.CRM_AUTOMATION_ACTOR,limit:Number(e.CRM_AUTOMATION_LIMIT||25),apply});
    console.log(JSON.stringify({status:result.failed||result.unconfirmed?'PARTIAL':'PASS',...result}));
    if(result.failed||result.unconfirmed)process.exitCode=1;
}catch{console.error('CRM_AUTOMATION_SCHEDULE=FAILED_OR_NOT_AUTHORIZED');process.exitCode=1;}
