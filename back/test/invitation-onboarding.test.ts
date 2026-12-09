import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
const mocks=vi.hoisted(()=>({admin:vi.fn(),rpc:vi.fn(),lookup:vi.fn(),signup:vi.fn(),getUser:vi.fn()}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:mocks.admin}));
import { issueInvitation, redeemInvitedLogin, startInvitedSignup } from '../src/lib/invitation-onboarding';
const USER='11111111-1111-4111-8111-111111111111',ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',INVITE='22222222-2222-4222-8222-222222222222';
const client={auth:{signUp:mocks.signup,getUser:mocks.getUser}} as unknown as SupabaseClient;
const verified={id:USER,email:'qa@example.invalid',email_confirmed_at:'2026-12-01T00:00:00Z'};
function lookup(data:unknown,error:unknown=null){mocks.lookup.mockResolvedValue({data,error});}
describe('invitation authentication and write receipts',()=>{
 beforeEach(()=>{
  vi.resetAllMocks();type Query={select:()=>Query;eq:()=>Query;maybeSingle:typeof mocks.lookup};const q:Query={select:()=>q,eq:()=>q,maybeSingle:mocks.lookup};
  mocks.admin.mockReturnValue({from:()=>q,rpc:mocks.rpc});
  lookup({email:'QA@EXAMPLE.INVALID',role:'operacoes',expires_at:new Date(Date.now()+60000).toISOString()});
  mocks.getUser.mockResolvedValue({data:{user:verified},error:null});
  mocks.rpc.mockResolvedValue({data:{success:true,user_id:USER,organization_id:ORG},error:null});
 });
 it('signup does not grant membership even for an obfuscated signup identity or session',async()=>{
  mocks.signup.mockResolvedValue({data:{user:{id:USER},session:{access_token:'synthetic'}},error:null});
  expect(await startInvitedSignup(client,INVITE,'QA','qa-password')).toHaveProperty('success');
  expect(mocks.signup).toHaveBeenCalledExactlyOnceWith({email:'qa@example.invalid',password:'qa-password',options:{data:{full_name:'QA'}}});
  expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.getUser).not.toHaveBeenCalled();
 });
 it.each([null,{email:'qa@example.invalid',role:'invalid',expires_at:'2099-01-01'}, {email:'qa@example.invalid',role:'operacoes',expires_at:'invalid'}, {email:'qa@example.invalid',role:'operacoes',expires_at:'2000-01-01'}])('rejects invalid or expired invitation lookup %#',async data=>{
  lookup(data);expect(await startInvitedSignup(client,INVITE,'QA','qa-password')).toHaveProperty('error');expect(mocks.signup).not.toHaveBeenCalled();
 });
 it.each([{}, {...verified,email_confirmed_at:null},{...verified,email:'other@example.invalid'},{...verified,id:INVITE},{...verified,email_confirmed_at:'invalid'}])('never invokes privileged redemption for unverified identity %#',async user=>{
  mocks.getUser.mockResolvedValue({data:{user},error:null});expect(await redeemInvitedLogin(client,INVITE,USER,'synthetic','qa@example.invalid')).toBeNull();expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('derives redemption only from verified Auth and requires matching receipt',async()=>{
  expect(await redeemInvitedLogin(client,INVITE,USER,'synthetic','QA@EXAMPLE.INVALID')).toBe(ORG);
  expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith('synthetic');
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_redeem_invitation_atomic',{p_invite:INVITE,p_user:USER,p_email:'qa@example.invalid'});
  mocks.rpc.mockResolvedValue({data:{success:true,user_id:INVITE,organization_id:ORG},error:null});
  expect(await redeemInvitedLogin(client,INVITE,USER,'synthetic','qa@example.invalid')).toBeNull();
 });
 it('fails closed on rejected and ambiguous RPCs',async()=>{
  mocks.rpc.mockRejectedValueOnce(Error('unknown outcome'));
  expect(await redeemInvitedLogin(client,INVITE,USER,'synthetic','qa@example.invalid')).toBeNull();
  mocks.rpc.mockResolvedValueOnce({data:null,error:{code:'42501'}});
  expect(await redeemInvitedLogin(client,INVITE,USER,'synthetic','qa@example.invalid')).toBeNull();
 });
 it('issues through one transaction, normalizes sales alias and verifies actual receipt',async()=>{
  mocks.rpc.mockResolvedValue({data:{success:true,id:INVITE,organization_id:ORG,role:'vendedor'},error:null});
  expect(await issueInvitation(' QA@EXAMPLE.INVALID ','sales',ORG,USER)).toEqual({success:true,inviteId:INVITE});
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('crm_create_invitation_atomic',{p_org:ORG,p_actor:USER,p_email:'qa@example.invalid',p_role:'vendedor'});
  mocks.rpc.mockResolvedValue({data:{success:true,id:INVITE,organization_id:ORG,role:'admin'},error:null});
  expect((await issueInvitation('qa@example.invalid','sales',ORG,USER)).success).toBe(false);
 });
 it('denies invalid token, roles and email before lookup or mutation',async()=>{
  expect(await startInvitedSignup(client,'bad','QA','qa-password')).toHaveProperty('error');
  expect(await redeemInvitedLogin(client,'bad',USER,'synthetic','qa@example.invalid')).toBeNull();
  expect((await issueInvitation('qa@example.invalid','__proto__',ORG,USER)).success).toBe(false);
  expect((await issueInvitation('bad','admin',ORG,USER)).success).toBe(false);
  expect(mocks.admin).not.toHaveBeenCalled();expect(mocks.getUser).not.toHaveBeenCalled();
 });
});
