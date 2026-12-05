import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mocks.rpc})}));
import { AccountService } from '../src/services/AccountService';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
const org='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',actor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',id='cccccccc-cccc-4ccc-8ccc-cccccccccccc',rev='dddddddd-dddd-4ddd-8ddd-dddddddddddd',next='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
describe('account aggregate revision',()=>{
 beforeEach(()=>vi.resetAllMocks());
 it('rejects a missing or invalid version before database access',async()=>{
  expect((await AccountService.updateAccount(actor,org,id,{name:'QA'})).success).toBe(false);
  expect((await AccountService.updateAccount(actor,org,id,{name:'QA',aggregate_revision:'invalid'})).success).toBe(false);
  expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('sends the expected version separately and checks the final receipt',async()=>{
  mocks.rpc.mockResolvedValue({data:{success:true,id,account:{id,organization_id:org,aggregate_revision:next}},error:null});
  expect((await AccountService.updateAccount(actor,org,id,{name:'QA',aggregate_revision:rev})).success).toBe(true);
  expect(mocks.rpc).toHaveBeenCalledWith('crm_save_account_revisioned',{p_org:org,p_actor:actor,p_id:id,p_mode:'update',p_expected_revision:rev,p_account:{name:'Qa'},p_contacts:null,p_branches:null});
 });
 it('does not report success with a stale receipt or conflict',async()=>{
  mocks.rpc.mockResolvedValue({data:{success:true,id,account:{id,organization_id:org,aggregate_revision:rev}},error:null});
  expect((await AccountService.updateAccount(actor,org,id,{aggregate_revision:rev})).success).toBe(false);
  mocks.rpc.mockResolvedValue({data:null,error:{message:'CRM_ACCOUNT_STALE'}});
  expect(await AccountService.updateAccount(actor,org,id,{aggregate_revision:rev})).toMatchObject({success:false,error:expect.stringContaining('Empresa alterada')});
 });
 it('requires a confirmed result before closing the company form',()=>{
  const form=readFileSync(resolve(__dirname,'../..','front/src/components/customers/CustomerFormModal.tsx'),'utf8');
  const submitSource=form.includes('const handleSubmit =')
   ? form
   : readFileSync(resolve(__dirname,'../..','front/src/components/customers/useCustomerFormState.ts'),'utf8');
  const submit=submitSource.split('const handleSubmit =')[1].split('const addContact =')[0];
  expect(submit.indexOf('if (!result.success)')).toBeGreaterThan(0);
  expect(submit.indexOf('onOpenChange(false)')).toBeGreaterThan(submit.indexOf('if (!result.success)'));
  expect(form).toContain('role="alert"');
  expect(submit).toContain('saveInFlight.current');
 });
});
