// Explicitly invoked maintenance batch. No cron or hosted run is enabled.
import { createClient } from '@supabase/supabase-js';
import { runStorageMaintenance } from './lib/storage-maintenance.mjs';
const e=process.env;
try {
    const argv=process.argv.slice(2);
    if(argv.some(x=>x!=='--apply')||argv.length>1)throw Error('CRM_STORAGE_MAINTENANCE_ARGUMENT_INVALID');
    const apply=argv[0]==='--apply';
    const url=new URL(e.CRM_STORAGE_MAINTENANCE_TARGET_URL||'');
    if(url.href!==new URL(e.NEXT_PUBLIC_SUPABASE_URL||'').href||url.username||url.password||
        url.search||url.hash||url.pathname!=='/'||
        !(url.protocol==='https:'||(url.protocol==='http:'&&url.hostname==='127.0.0.1'&&url.port==='54321'))||
        !e.SUPABASE_SERVICE_ROLE_KEY)throw Error('CRM_STORAGE_MAINTENANCE_TARGET_INVALID');
    if(apply&&e.CRM_STORAGE_MAINTENANCE_ALLOW_APPLY!=='true')throw Error('CRM_STORAGE_MAINTENANCE_APPLY_NOT_AUTHORIZED');
    const db=createClient(url.origin,e.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
    const result=await runStorageMaintenance(db,{organizationId:e.CRM_STORAGE_MAINTENANCE_ORG,actorId:e.CRM_STORAGE_MAINTENANCE_ACTOR,limit:Number(e.CRM_STORAGE_MAINTENANCE_LIMIT||25),apply});
    console.log(JSON.stringify({status:result.failed?'PARTIAL':'PASS',...result}));
    if(result.failed)process.exitCode=1;
}catch{console.error('CRM_STORAGE_MAINTENANCE=FAILED_OR_NOT_AUTHORIZED');process.exitCode=1;}
