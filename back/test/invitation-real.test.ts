import { expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';
import { randomUUID, randomBytes } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { existsSync } from 'node:fs';
import { issueInvitation, startInvitedSignup, redeemInvitedLogin } from '../src/lib/invitation-onboarding';

// Full integration is separately gated and cannot contact a hosted project.
it.skipIf(process.env.CRM_INVITATION_REAL_QA !== 'true')('real Auth, PostgREST, migration, one-time redemption and rollback on disposable Supabase', async()=>{
 const env=process.env, url=env.NEXT_PUBLIC_SUPABASE_URL;
 if(url!=='http://127.0.0.1:54321'||env.CRM_E2E_BACKEND_ISOLATED!=='true'||!env.RUNNER_TEMP||!env.SUPABASE_SERVICE_ROLE_KEY||!env.NEXT_PUBLIC_SUPABASE_ANON_KEY)throw Error('INVITE_QA_UNSAFE_TARGET');
 const root=resolve(env.RUNNER_TEMP,'crm-invitation-stack');
 const migration=env.CRM_INVITATION_GENERATED_MIGRATION;
 if(!migration||dirname(migration)!==resolve(root,'supabase/migrations')||!existsSync(migration)||existsSync(resolve(root,'supabase/.temp/project-ref')))throw Error('INVITE_QA_UNSAFE_MIGRATION');
 const runSql=(sql:string)=>execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-Atqc',sql],{env:{...env,PGPASSWORD:'postgres'},encoding:'utf8'}).trim();
 const apply=()=>execFileSync('supabase',['migration','up','--local'],{cwd:root,encoding:'utf8',env});
 const service=createClient(url,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
 const browser=()=>createClient(url,env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}});
 type Ok<R>=NonNullable<Extract<R,{error:null}> extends {data:infer D}?D:never>;
 const good=<R extends {data:unknown;error:{code?:string;name?:string}|null}>(r:R):Ok<R>=>{expect(r.error?.code||r.error?.name||null).toBeNull();return r.data as Ok<R>;};
 const org=randomUUID(),other=randomUUID();
 const pwd=()=>randomBytes(25).toString('base64url')+'9Q!';
 async function actor(label:string,role:string,tenant:string){
  const email=label+'@example.invalid',password=pwd();
  const created=good(await service.auth.admin.createUser({email,password,email_confirm:true}));
  const id=created.user.id;
  good(await service.from('profiles').update({organization_id:tenant,role,roles:[role]}).eq('id',id).select('id').single());
  const client=browser();good(await client.auth.signInWithPassword({email,password}));return {id,client};
 }
 // Wait only on schema-cache readiness, never retry a mutation.
 for(let i=0;i<40;i++){
  const result=await service.from('profiles').select('id').limit(1);
  if(!result.error)break;
  if(!['PGRST205','PGRST002'].includes(result.error.code)||i===39)throw Error('INVITE_QA_PROFILE_CACHE');
  await new Promise(r=>setTimeout(r,500));
 }
 const admin=await actor('qa-invite-admin','admin',org),seller=await actor('qa-invite-seller','vendedor',org),foreign=await actor('qa-invite-foreign','admin',other);
 const pending=good(await service.from('invitations').insert({email:'old@example.invalid',role:'support',organization_id:org,invited_by:admin.id,expires_at:new Date(Date.now()+600000).toISOString()}).select('id').single());
 expect((await seller.client.from('invitations').select('id').eq('id',pending.id)).data).toEqual([{id:pending.id}]);
 try{
  execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p','54322','-U','postgres','-d','postgres','-f',migration],{env:{...env,PGPASSWORD:'postgres'},stdio:'pipe'});
  throw Error('INVITE_QA_EXPECTED_PRECONDITION');
 }catch(e){expect(String((e as {stderr?:unknown}).stderr||'')).toContain('CRM_INVITATION_REISSUE_REVIEW_REQUIRED');}
 expect(runSql("select has_table_privilege('authenticated','public.invitations','SELECT')")).toBe('t');
 good(await service.from('invitations').delete().eq('id',pending.id));
 apply();apply();
 const version=migration.split('/').pop()!.split('_')[0];
 expect(version).toMatch(/^\d{14}$/);expect(runSql("select count(*) from supabase_migrations.schema_migrations where version='"+version+"'")).toBe('1');
 runSql("notify pgrst, 'reload schema'");
 for(let i=0;i<40;i++){
  const result=await service.rpc('crm_create_invitation_atomic',{p_org:null,p_actor:null,p_email:null,p_role:null});
  if(result.error?.code==='22023')break;
  if(result.error?.code!=='PGRST202'||i===39)throw Error('INVITE_QA_RPC_CACHE');
  await new Promise(r=>setTimeout(r,500));
 }
 for(const client of [browser(),seller.client,admin.client,foreign.client]){
  expect((await client.from('invitations').select('id')).error).not.toBeNull();
  expect((await client.from('invitations').insert({email:'deny@example.invalid',role:'admin',organization_id:org,invited_by:admin.id,expires_at:new Date().toISOString()})).error).not.toBeNull();
  expect((await client.from('invitations').update({role:'admin'}).eq('id',pending.id)).error).not.toBeNull();
  expect((await client.from('invitations').delete().eq('id',pending.id)).error).not.toBeNull();
  expect((await client.rpc('crm_create_invitation_atomic',{p_org:org,p_actor:admin.id,p_email:'deny@example.invalid',p_role:'admin'})).error).not.toBeNull();
  expect((await client.rpc('crm_redeem_invitation_atomic',{p_invite:pending.id,p_user:seller.id,p_email:'deny@example.invalid'})).error).not.toBeNull();
 }
 expect((await issueInvitation('deny@example.invalid','admin',org,seller.id)).success).toBe(false);
 expect((await issueInvitation('deny@example.invalid','admin',org,foreign.id)).success).toBe(false);
 expect((await issueInvitation('qa-invite-admin@example.invalid','support',org,admin.id)).success).toBe(false);
 const address='qa-invited@example.invalid',password=pwd();
 const issued=await issueInvitation(address,'support',org,admin.id);expect(issued.success).toBe(true);
 if(!issued.inviteId)throw Error('INVITE_QA_MISSING_RECEIPT');const token=issued.inviteId;
 expect((await issueInvitation(address,'admin',other,foreign.id)).success).toBe(false);
 expect(await startInvitedSignup(browser(),token,'Synthetic invite',password)).toHaveProperty('success');
 const profile=good(await service.from('profiles').select('id,organization_id,role').eq('email',address).single());
 expect(profile.organization_id).toBeNull();expect(profile.role).toBe('vendedor');
 expect(good(await service.from('invitations').select('status').eq('id',token).single()).status).toBe('pending');
 const unconfirmed=await browser().auth.signInWithPassword({email:address,password});expect(unconfirmed.error).not.toBeNull();
 // Synthetic confirmation only: no real email provider or hosted users involved.
 good(await service.auth.admin.updateUserById(profile.id,{email_confirm:true}));
 const invited=browser(),signed=good(await invited.auth.signInWithPassword({email:address,password}));
 const access=signed.session.access_token;
 expect(await redeemInvitedLogin(invited,token,foreign.id,access,address)).toBeNull();
 expect(await redeemInvitedLogin(invited,token,profile.id,access,'wrong@example.invalid')).toBeNull();
 // A revoked inviter cannot authorize a new membership.
 good(await service.from('profiles').update({status:'inactive'}).eq('id',admin.id));
 expect(await redeemInvitedLogin(invited,token,profile.id,access,address)).toBeNull();
 good(await service.from('profiles').update({status:'active'}).eq('id',admin.id));
 runSql("create function public.qa_invite_fail_audit() returns trigger language plpgsql as $$ begin if new.action='admin.users.invite.redeemed' then raise exception 'QA_INJECTED_INVITE_FAILURE'; end if; return new; end $$; create trigger qa_invite_fail_audit before insert on public.audit_logs for each row execute function public.qa_invite_fail_audit()");
 try{
  expect(await redeemInvitedLogin(invited,token,profile.id,access,address)).toBeNull();
  expect(good(await service.from('profiles').select('organization_id').eq('id',profile.id).single()).organization_id).toBeNull();
  expect(good(await service.from('invitations').select('status').eq('id',token).single()).status).toBe('pending');
 }finally{runSql('drop trigger qa_invite_fail_audit on public.audit_logs; drop function public.qa_invite_fail_audit()');}
 const race=await Promise.all([redeemInvitedLogin(invited,token,profile.id,access,address),redeemInvitedLogin(invited,token,profile.id,access,address)]);
 expect(race.filter(x=>x===org)).toHaveLength(1);expect(race.filter(x=>x===null)).toHaveLength(1);
 expect(good(await service.from('profiles').select('organization_id,role,roles').eq('id',profile.id).single())).toEqual({organization_id:org,role:'support',roles:['support']});
 expect(good(await service.from('invitations').select('status').eq('id',token).single()).status).toBe('accepted');
 expect(await redeemInvitedLogin(invited,token,profile.id,access,address)).toBeNull();
 expect(good(await service.from('audit_logs').select('action,details').eq('organization_id',org).in('action',['admin.users.invite.committed','admin.users.invite.redeemed']))).toHaveLength(2);
 console.log('CRM_INVITATION_REAL_QA=PASS; local Auth verification; ACL; transaction rollback; one winner; migration replay');
},180000);
