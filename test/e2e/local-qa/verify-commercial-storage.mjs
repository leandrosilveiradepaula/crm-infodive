// Actual local Auth, Data API and private Storage. No hosted target or secrets.
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';

const e=process.env;
if(e.NEXT_PUBLIC_SUPABASE_URL!=='http://127.0.0.1:54321'||e.CRM_E2E_BACKEND_ISOLATED!=='true'||e.CRM_E2E_TEST_TARGET!=='isolated'||!e.CRM_E2E_ACCOUNTS_FILE||!e.SUPABASE_SERVICE_ROLE_KEY) throw Error('QA_UNSAFE_TARGET');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const db=createClient(e.NEXT_PUBLIC_SUPABASE_URL,e.SUPABASE_SERVICE_ROLE_KEY,opts);
const client=createClient(e.NEXT_PUBLIC_SUPABASE_URL,e.NEXT_PUBLIC_SUPABASE_ANON_KEY,opts);
const checks=[];
function ok(value,label){if(!value)throw Error(label);checks.push(label);}
function result(r,label){if(r.error)throw Error(label+':'+(r.error.code||r.error.statusCode||'ERROR'));return r.data;}
const creds=JSON.parse(await readFile(e.CRM_E2E_ACCOUNTS_FILE,'utf8')).find(x=>x.email==='qa-admin@example.invalid');
const auth=result(await client.auth.signInWithPassword({email:creds.email,password:creds.password}),'QA_AUTH');
const actor=auth.user.id;
const profile=result(await db.from('profiles').select('organization_id').eq('id',actor).single(),'QA_PROFILE');
const org=profile.organization_id;
const deal=result(await db.from('deals').insert({organization_id:org,owner_id:actor,title:'QA storage transaction',company:'Synthetic company',stage:'qualification'}).select('id').single(),'QA_DEAL');
const unauth=await client.from('deals').update({title:'Unauthorized direct write'}).eq('id',deal.id).select('id');
ok(!!unauth.error,'direct authenticated DML denied');
const catalogProduct=result(await db.from('products').insert({organization_id:org,name:'QA catalog ACL',brand:'Synthetic',category:'Hardware',sku:'QA-CATALOG-ACL-'+randomUUID()}).select('id,name').single(),'QA_CATALOG_PRODUCT');
for(const attempt of [
    client.from('products').insert({organization_id:org,name:'Forbidden direct catalog insert',brand:'Synthetic',category:'Hardware'}).select('id'),
    client.from('products').update({name:'Forbidden direct catalog update'}).eq('id',catalogProduct.id).select('id'),
    client.from('products').delete().eq('id',catalogProduct.id).select('id'),
])ok(!!(await attempt).error,'direct authenticated catalog mutation denied');
ok(result(await db.from('products').select('name').eq('id',catalogProduct.id).single(),'QA_CATALOG_READBACK').name===catalogProduct.name,'direct denial preserves catalog');
result(await db.from('products').delete().eq('id',catalogProduct.id),'QA_CATALOG_CLEANUP');
const unauthorizedRpc=await client.rpc('crm_update_deal_atomic',{p_org:org,p_actor:actor,p_deal:deal.id,p_updates:{title:'Forbidden RPC'}});
ok(!!unauthorizedRpc.error,'authenticated RPC denied');
const updated=result(await db.rpc('crm_update_deal_atomic',{p_org:org,p_actor:actor,p_deal:deal.id,p_updates:{title:'QA storage transaction updated'}}),'QA_UPDATE_RPC');
ok(updated.title==='QA storage transaction updated','service role actual PostgREST write');
const buckets=result(await db.storage.listBuckets(),'QA_BUCKETS');
if(!buckets.some(b=>b.name==='documents'))result(await db.storage.createBucket('documents',{public:false}),'QA_CREATE_BUCKET');
else ok(buckets.find(b=>b.name==='documents').public===false,'documents bucket private');
const bytes=Buffer.from('Synthetic CRM Storage proof');
const path=[org,'deal',deal.id,randomUUID()+'-qa.txt'].join('/');
const bucket=db.storage.from('documents');
const reservation=result(await db.rpc('crm_reserve_storage_upload',{p_org:org,p_actor:actor,p_type:'deal',p_entity:deal.id,p_path:path}),'QA_RESERVE');
ok(reservation.success===true,'upload intent reserved before physical write');
result(await bucket.upload(path,bytes,{contentType:'text/plain',upsert:false}),'QA_UPLOAD');
const doc=result(await db.rpc('crm_attach_document',{p_org:org,p_actor:actor,p_type:'deal',p_entity:deal.id,p_doc:{name:'qa.txt',file_path:path,file_type:'text/plain',file_size:bytes.length,category:'outro'}}),'QA_ATTACH');
ok(doc.file_path===path,'metadata linked to uploaded object');
const signed=result(await bucket.createSignedUrl(path,60),'QA_SIGN');
const url=new URL(signed.signedUrl);
ok(url.hostname==='127.0.0.1'&&url.port==='54321','signed URL local only');
const downloaded=await fetch(url);
ok(downloaded.ok && Buffer.from(await downloaded.arrayBuffer()).equals(bytes),'physical file roundtrip');
const detached=result(await db.rpc('crm_detach_document_atomic',{p_org:org,p_actor:actor,p_doc:doc.id}),'QA_DETACH');
ok(detached.success===true&&detached.removed===false&&detached.file_path===path,'durable detach before storage delete');
const retry=result(await db.rpc('crm_detach_document_atomic',{p_org:org,p_actor:actor,p_doc:doc.id}),'QA_RETRY');
ok(retry.file_path===path&&retry.removed===false,'pending cleanup replay');
result(await bucket.remove([path]),'QA_REMOVE');
const missing=await bucket.download(path);
ok(!!missing.error,'physical object removed');
const ack=result(await db.rpc('crm_ack_document_cleanup',{p_org:org,p_actor:actor,p_doc:doc.id,p_path:path}),'QA_ACK');
ok(ack.success===true,'cleanup acknowledged');
const done=result(await db.rpc('crm_detach_document_atomic',{p_org:org,p_actor:actor,p_doc:doc.id}),'QA_DONE');
ok(done.removed===true,'completed cleanup replay');
const absent=result(await db.from('documents').select('id').eq('id',doc.id),'QA_METADATA_ABSENT');
ok(absent.length===0,'metadata no longer exists');
// Recover a definite orphan via the same bounded maintenance runner used
// by an operator; leave an uncertain object untouched for manual review.
const orphanPath=[org,'deal',deal.id,randomUUID()+'-orphan.txt'].join('/');
const uncertainPath=[org,'deal',deal.id,randomUUID()+'-uncertain.txt'].join('/');
const orphan=result(await db.rpc('crm_reserve_storage_upload',{p_org:org,p_actor:actor,p_type:'deal',p_entity:deal.id,p_path:orphanPath}),'QA_ORPHAN_RESERVE');
result(await db.rpc('crm_reserve_storage_upload',{p_org:org,p_actor:actor,p_type:'deal',p_entity:deal.id,p_path:uncertainPath}),'QA_UNCERTAIN_RESERVE');
result(await bucket.upload(orphanPath,bytes,{contentType:'text/plain',upsert:false}),'QA_ORPHAN_UPLOAD');
result(await bucket.upload(uncertainPath,bytes,{contentType:'text/plain',upsert:false}),'QA_UNCERTAIN_UPLOAD');
result(await db.rpc('crm_abandon_storage_upload',{p_org:org,p_actor:actor,p_intent:orphan.id}),'QA_ORPHAN_QUEUE');
const {runStorageMaintenance}=await import('../../../back/scripts/lib/storage-maintenance.mjs');
const report=await runStorageMaintenance(db,{organizationId:org,actorId:actor,limit:10,apply:false});
ok(report.orphanCount===1&&report.completed===0,'report-only leaves orphan untouched');
ok(!(await bucket.download(orphanPath)).error,'dry run has no physical deletion');
const recovered=await runStorageMaintenance(db,{organizationId:org,actorId:actor,limit:10,apply:true});
ok(recovered.completed===1&&recovered.failed===0,'known orphan recovered by maintenance runner');
ok(!!(await bucket.download(orphanPath)).error,'known orphan physically removed');
ok(!(await bucket.download(uncertainPath)).error,'uncertain object not purged');
const replay=await runStorageMaintenance(db,{organizationId:org,actorId:actor,limit:10,apply:true});
ok(replay.completed===0&&replay.orphanCount===0,'maintenance replay is empty');
result(await db.rpc('crm_delete_empty_record',{p_org:org,p_actor:actor,p_kind:'deal',p_id:deal.id}),'QA_REMOVE_EMPTY_DEAL');
console.log(JSON.stringify({status:'PASS',sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),checks:checks.length,passed:checks,isolated:true,storage:true}));
