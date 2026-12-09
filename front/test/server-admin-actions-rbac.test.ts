import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  requirePermission: vi.fn(),
  requireAuditedAdminAction: vi.fn(),
  requireSessionContext: vi.fn(),
  createAdminClient: vi.fn(),
  userService: {
    getUsers:vi.fn(),updateUserRole:vi.fn(),archiveUser:vi.fn(),
    updateUserProfile:vi.fn(),createInvitation:vi.fn(),updateMyProfile:vi.fn(),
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
vi.mock('@crm/back/lib/supabase/admin',()=>({createAdminClient:mocked.createAdminClient}));
vi.mock('@crm/back/services/UserService',()=>({UserService:mocked.userService}));
vi.mock('@crm/back/services/SettingsService', async (importOriginal) => ({
  ...await importOriginal<typeof import('@crm/back/services/SettingsService')>(), SettingsService: mocked.settingsService,
}));
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}));

import * as settings from '@crm/back/api/settings';
import * as users from '@crm/back/api/settings';
import * as audit from '@crm/back/services/AuditService';
import * as priceLists from '@crm/back/services/PriceListService';
import { GET as authMe } from '../src/app/api/auth/me/route';

const ID='11111111-1111-4111-8111-111111111111';
const OTHER_ID='22222222-2222-4222-8222-222222222222';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const directWrites: Array<[string,()=>Promise<unknown>]> = [
  ['updateUserRole',()=>settings.updateUserRole(ID,'admin')],
  ['archiveUserAction settings',()=>settings.archiveUserAction(ID)],
  ['updateUserProfile',()=>settings.updateUserProfile(ID,{role:'admin'})],
  ['createInvitationAction',()=>settings.createInvitationAction('example@invalid.test','admin')],
  ['savePipelineStages',()=>settings.savePipelineStages([])],
  ['updateUserAction alternate',()=>users.updateUserAction(ID,{role:'admin'})],
  ['archiveUserAction alternate',()=>users.archiveUserAction(ID)],
];

const directReads: Array<[string,()=>Promise<unknown>]> = [
  ['settings getUsers',()=>settings.getUsers()],
  ['alternate getUsers',()=>users.getUsers()],
  ['audit log viewer',()=>audit.getAuditLogs()],
];

interface MockQueryChain {
  select: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  eq: ReturnType<typeof vi.fn>;
  maybeSingle: ReturnType<typeof vi.fn>;
  then: (resolve: (value: unknown) => unknown) => Promise<unknown>;
}

function query(result: { data?: unknown; error?: unknown }): MockQueryChain {
  const chain: MockQueryChain = {
    select: vi.fn(() => chain),
    update: vi.fn(() => chain),
    eq: vi.fn(() => chain),
    maybeSingle: vi.fn(async () => result),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

function adminClient(...queries: MockQueryChain[]) {
  return { from: vi.fn(() => queries.shift()) };
}

describe('direct Server Action RBAC, not UI hiding',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocked.requirePermission.mockRejectedValue(new Error('Forbidden: server-side permission required'));
    mocked.requireAuditedAdminAction.mockRejectedValue(new Error('Forbidden: server-side permission required'));
    mocked.requireSessionContext.mockRejectedValue(new Error('Unauthorized'));
  });

  it.each(directWrites)('denies %s before any service-role mutation',async (_name,execute)=>{
    await expect(execute()).rejects.toThrow('Forbidden');
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
    expect(mocked.userService.updateUserRole).not.toHaveBeenCalled();
    expect(mocked.userService.archiveUser).not.toHaveBeenCalled();
    expect(mocked.settingsService.savePipelineStages).not.toHaveBeenCalled();
  });

  it('requires a new-database Actor for organization writes instead of using the legacy session', async () => {
    await expect(settings.saveOrgSettings({ name: 'Synthetic Organization', revision: 0 }))
      .rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED' });
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it.each(directReads)('denies privileged read %s without server role',async (_name,execute)=>{
    await expect(execute()).rejects.toThrow('Forbidden');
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

  it('never lets a client forge security audit data',async ()=>{
    const result=await audit.createAuditLog({user:'admin',action:'fake_success',details:'fake',
      category:'security',ip:'127.0.0.1'});
    expect(result.success).toBe(false);
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('allows a genuine own-profile edit but not role updates through that path',async ()=>{
    mocked.requireSessionContext.mockResolvedValue({userId:ID,organizationId:ORG});
    mocked.userService.updateMyProfile.mockResolvedValue({success:true});
    await expect(settings.updateMyProfile({full_name:'Example'})).resolves.toMatchObject({success:true});
    expect(mocked.userService.updateMyProfile).toHaveBeenCalledWith(ID,ORG,{full_name:'Example'});
    expect(mocked.requireAuditedAdminAction).not.toHaveBeenCalled();
  });

  it('rejects self-archive even for a privileged caller',async ()=>{
    mocked.requireAuditedAdminAction.mockResolvedValue({userId:ID,organizationId:ORG});
    await expect(settings.archiveUserAction(ID)).rejects.toThrow('cannot archive');
    await expect(users.archiveUserAction(ID)).rejects.toThrow('cannot archive');
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('denies /api/auth/me on revoked session rather than returning 200',async ()=>{
    const res=await authMe();
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('Unauthorized');
    expect(mocked.userService.getUserProfile).not.toHaveBeenCalled();
  });

  it('denies /api/auth/me if a profile vanishes after session validation',async ()=>{
    mocked.requireSessionContext.mockResolvedValue({userId:ID,organizationId:ORG});
    mocked.userService.getUserProfile.mockResolvedValue({success:false,error:'Not found'});
    const res=await authMe();
    expect(res.status).toBe(401);
    expect(mocked.userService.getUserProfile).toHaveBeenCalledWith(ID,ORG);
  });

  it('uses the current tenant from the server on /api/auth/me',async ()=>{
    mocked.requireSessionContext.mockResolvedValue({userId:ID,organizationId:ORG});
    mocked.userService.getUserProfile.mockResolvedValue({success:true,data:{id:ID,organization_id:ORG,role:'vendedor'}});
    const res=await authMe();
    expect(res.status).toBe(200);
    const json=await res.json();
    expect(json.userId).toBe(ID);
    expect(json.profile.organization_id).toBe(ORG);
  });
});

describe('tenant-scoped user mutation receipts', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.requireAuditedAdminAction.mockResolvedValue({ userId: OTHER_ID, organizationId: ORG });
  });

  it.each(['missing target', 'cross-tenant target'])('fails an update with an empty receipt for a %s', async () => {
    const update = query({ data: null, error: null });
    mocked.createAdminClient.mockReturnValue(adminClient(update));

    await expect(users.updateUserAction(ID, { role: 'admin' })).resolves.toMatchObject({ success: false });
    expect(update.update).toHaveBeenCalledWith({ role: 'admin' });
    expect(update.select).toHaveBeenCalledWith('id,organization_id');
    expect(update.maybeSingle).toHaveBeenCalled();
  });

  it('fails an update when its database mutation returns an error', async () => {
    const update = query({ data: null, error: new Error('database unavailable') });
    mocked.createAdminClient.mockReturnValue(adminClient(update));

    await expect(users.updateUserAction(ID, { role: 'admin' })).resolves.toMatchObject({
      success: false,
      error: 'database unavailable',
    });
  });

  it('keeps role mapping and returns success only for the requested update receipt', async () => {
    const update = query({ data: { id: ID, organization_id: ORG }, error: null });
    mocked.createAdminClient.mockReturnValue(adminClient(update));

    await expect(users.updateUserAction(ID, { roles: ['vendedor', 'operacoes'] })).resolves.toEqual({ success: true });
    expect(update.update).toHaveBeenCalledWith({ roles: ['vendedor', 'operacoes'], role: 'vendedor' });
  });

  it.each([undefined, OTHER_ID])('delegates both archive entry points to the same actor-scoped transaction', async (newOwner) => {
    mocked.userService.archiveUser.mockResolvedValue({success:true});
    await expect(settings.archiveUserAction(ID,newOwner)).resolves.toEqual({success:true});
    await expect(users.archiveUserAction(ID,newOwner)).resolves.toEqual({success:true});
    expect(mocked.userService.archiveUser).toHaveBeenNthCalledWith(1,ID,ORG,OTHER_ID,newOwner);
    expect(mocked.userService.archiveUser).toHaveBeenNthCalledWith(2,ID,ORG,OTHER_ID,newOwner);
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('propagates a failed atomic archive instead of announcing success',async()=>{
    mocked.userService.archiveUser.mockResolvedValue({success:false,error:'Arquivamento não confirmado'});
    await expect(users.archiveUserAction(ID,OTHER_ID)).resolves.toMatchObject({success:false});
  });

});
