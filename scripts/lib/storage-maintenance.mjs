// Server-only / operator-only; never import into a client bundle.
// No arbitrary user-supplied object paths. Each pending item must be resolved
// again by a service-role RPC with a current scoped admin/manager.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function verified(r) {
    if (r.error || r.data?.success!==true) throw Error('CRM_STORAGE_MAINTENANCE_RPC_FAILED');
    return r.data;
}
function safePath(path,org,kind) {
    if(typeof path!=='string'||path.length>1024||path.includes('\\')||!path.startsWith(org+'/'))return false;
    const parts=path.split('/');
    if(parts[1]==='invoices')return kind==='orphan'&&parts.length===3&&/^[0-9a-f-]{36}_[0-9a-f-]{36}\.(pdf|xml)$/.test(parts[2]);
    return parts.length===4&&['deal','account'].includes(parts[1])&&uuid.test(parts[2])&&!!parts[3]&&parts[3]!=='.'&&parts[3]!=='..';
}
export async function runStorageMaintenance(db,{organizationId,actorId,limit=25,apply=false}) {
    if(!uuid.test(organizationId||'')||!uuid.test(actorId||'')||!Number.isInteger(limit)||limit<1||limit>100||typeof apply!=='boolean')throw Error('CRM_STORAGE_MAINTENANCE_SCOPE_INVALID');
    const args={p_org:organizationId,p_actor:actorId};
    const snapshot=verified(await db.rpc('crm_storage_maintenance_snapshot',{...args,p_limit:limit}));
    if(!Array.isArray(snapshot.pending)||snapshot.pending.length>limit||![snapshot.detached_count,snapshot.orphan_count,snapshot.uncertain_count].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('CRM_STORAGE_MAINTENANCE_INVALID_RECEIPT');
    const report={apply,detachedCount:snapshot.detached_count,orphanCount:snapshot.orphan_count,uncertainCount:snapshot.uncertain_count,selected:snapshot.pending.length,completed:0,failed:0};
    if(!apply)return report;
    const bucket=db.storage.from('documents');
    for(const item of snapshot.pending) {
        try {
            if(!uuid.test(item?.id||'')||!['detached','orphan'].includes(item.kind))throw Error('CRM_STORAGE_MAINTENANCE_INVALID_ITEM');
            const detach=item.kind==='detached';
            const prepared=verified(await db.rpc(detach?'crm_detach_document_atomic':'crm_orphan_cleanup',
                detach?{...args,p_doc:item.id}:{...args,p_intent:item.id,p_ack:false,p_path:null}));
            if(prepared.removed===true){report.completed++;continue;}
            if(!safePath(prepared.file_path,organizationId,item.kind))throw Error('CRM_STORAGE_MAINTENANCE_INVALID_PATH');
            const removed=await bucket.remove([prepared.file_path]);
            if(removed.error)throw Error('CRM_STORAGE_MAINTENANCE_REMOVE_FAILED');
            verified(await db.rpc(detach?'crm_ack_document_cleanup':'crm_orphan_cleanup',
                detach?{...args,p_doc:item.id,p_path:prepared.file_path}:{...args,p_intent:item.id,p_ack:true,p_path:prepared.file_path}));
            report.completed++;
        }catch{report.failed++;}
    }
    return report;
}
