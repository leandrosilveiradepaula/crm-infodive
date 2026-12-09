import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmApiError } from '@crm/back/contracts/api-rpc';

const mocked = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  requireAuditedAdminAction: vi.fn(),
  requireSessionContext: vi.fn(),
  requireRequestActor: vi.fn(),
  withActor: vi.fn(),
  createAdminClient: vi.fn(),
  userService: {
    updateMyProfile:vi.fn(),
    getUserProfile:vi.fn(),
  },
  settingsService: {
    getOrgSettings:vi.fn(),
    getPipelineStages:vi.fn(),savePipelineStages:vi.fn(),
  },
}));

vi.mock('@crm/back/lib/server-authorization',()=>({requirePermission:mocked.requirePermission}));
vi.mock('@crm/back/lib/admin-audit',()=>({requireAuditedAdminAction:mocked.requireAuditedAdminAction}));
vi.mock('@crm/back/lib/auth-server',()=>({requireSessionContext:mocked.requireSessionContext}));
vi.mock('@crm/back/lib/request-actor',()=>({requireRequestActor:mocked.requireRequestActor}));
vi.mock('@crm/back/db/actor',()=>({withActor:mocked.withActor}));
vi.mock('@crm/back/repositories/profiles-repository',()=>({findProfileById:vi.fn()}));
vi.mock('@crm/back/lib/supabase/admin',()=>({createAdminClient:mocked.createAdminClient}));
vi.mock('@crm/back/services/UserService',()=>({UserService:mocked.userService}));
vi.mock('@crm/back/services/SettingsService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@crm/back/services/SettingsService')>(), SettingsService: mocked.settingsService,
}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));

import * as settings from '@crm/back/api/settings';
import * as priceLists from '@crm/back/services/PriceListService';
import { GET as authMe } from '../src/app/api/auth/me/route';

const ID='11111111-1111-4111-8111-111111111111';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const directWrites: Array<[string,()=>Promise<unknown>]> = [
  ['savePipelineStages',()=>settings.savePipelineStages([])],
];

describe('direct Server Action RBAC, not UI hiding',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocked.requirePermission.mockRejectedValue(new Error('Forbidden: server-side permission required'));
    mocked.requireAuditedAdminAction.mockRejectedValue(new Error('Forbidden: server-side permission required'));
    mocked.requireSessionContext.mockRejectedValue(new Error('Unauthorized'));
    mocked.requireRequestActor.mockRejectedValue(new CrmApiError('CRM_UNAUTHENTICATED'));
  });

  it.each(directWrites)('denies %s before any service-role mutation',async (_name,execute)=>{
    await expect(execute()).rejects.toThrow('Forbidden');
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
    expect(mocked.settingsService.savePipelineStages).not.toHaveBeenCalled();
  });

  it('requires a new-database Actor for organization writes instead of using the legacy session', async () => {
    await expect(settings.saveOrgSettings({ name: 'Synthetic Organization', revision: 0 }))
      .rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED' });
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('denies price-list reads and writes even when the action returns a failure envelope',async ()=>{
    const reads=[() => priceLists.getPriceLists(), () => priceLists.getPriceListItems(ID), () => priceLists.getSupplierCostReferences(ID)];
    for (const read of reads) await expect(read()).rejects.toThrow('Forbidden');
    const attempts=[
      ()=>priceLists.previewPriceListAction({}),
      ()=>priceLists.confirmPriceListAction({},[],ID),
    ];
    for(const attempt of attempts){
      const result=await attempt();
      expect(result).toMatchObject({success:false});
    }
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('allows a genuine own-profile edit but not role updates through that path',async ()=>{
    mocked.requireSessionContext.mockResolvedValue({userId:ID,organizationId:ORG});
    mocked.userService.updateMyProfile.mockResolvedValue({success:true});
    await expect(settings.updateMyProfile({full_name:'Example'})).resolves.toMatchObject({success:true});
    expect(mocked.userService.updateMyProfile).toHaveBeenCalledWith(ID,ORG,{full_name:'Example'});
    expect(mocked.requireAuditedAdminAction).not.toHaveBeenCalled();
  });

  it('denies /api/auth/me on revoked session rather than returning 200',async ()=>{
    mocked.requireRequestActor.mockRejectedValue(new Error('Unauthorized'));
    const res=await authMe();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Unauthorized');
    expect(mocked.withActor).not.toHaveBeenCalled();
  });

  it('denies /api/auth/me if a profile vanishes after session validation',async ()=>{
    mocked.requireRequestActor.mockResolvedValue({userId:ID,organizationId:ORG,role:'vendedor'});
    mocked.withActor.mockResolvedValue(undefined);
    const res=await authMe();
    expect(res.status).toBe(401);
    expect(mocked.withActor).toHaveBeenCalledTimes(1);
  });

  it('uses the current tenant and live permissions from the server on /api/auth/me',async ()=>{
    const now = new Date('2026-12-09T12:00:00Z');
    mocked.requireRequestActor.mockResolvedValue({userId:ID,organizationId:ORG,role:'vendedor'});
    mocked.withActor.mockResolvedValue({
      id:ID,organization_id:ORG,name:'Vendedor Sintético',email:'v@example.invalid',
      role:'vendedor',status:'active',created_at:now,updated_at:now,
    });
    const res=await authMe();
    expect(res.status).toBe(200);
    const json=await res.json();
    expect(json.userId).toBe(ID);
    expect(json.profile.organization_id).toBe(ORG);
    expect(json.permissions).toContain('deals:edit');
  });
});
