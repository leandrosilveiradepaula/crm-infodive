import {beforeEach,describe,expect,it,vi} from 'vitest';
const mock=vi.hoisted(()=>({rpc:vi.fn(),session:vi.fn()}));
vi.mock('../src/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:mock.rpc})}));
vi.mock('../src/lib/auth-server',()=>({requireSessionContext:mock.session}));
import { AutomationService } from '../src/services/AutomationService';
import { createAutomation,updateAutomation,toggleAutomation,getAutomationWorkspace,getAutomationHistory } from '../src/api/automations';
import type { Automation } from '../src/contracts/automation';
const ORG='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ACTOR='11111111-1111-4111-8111-111111111111',ID='22222222-2222-4222-8222-222222222222';
const revision='a'.repeat(64);
const definition={name:'QA',description:'QA',category:'followup' as const,trigger:{type:'deal_created' as const,config:{}},conditions:[],actions:[{type:'create_task' as const,config:{title:'QA task'}}]};
const row={...definition,id:ID,organization_id:ORG,runtime_state:'ready',enabled:false,revision,execution_count:0,success_count:0,failure_count:0,skipped_count:0};
describe('automation runtime server authority',()=>{
    beforeEach(()=>{vi.resetAllMocks();mock.session.mockResolvedValue({userId:ACTOR,organizationId:ORG});});
    it('uses server actor and explicit configuration, not browser counters or activation',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,id:ID,automation:row},error:null});
        const result=await createAutomation({...definition,enabled:true,executionCount:99,createdBy:'forged'});
        expect(result.success).toBe(true);
        expect(mock.rpc).toHaveBeenCalledExactlyOnceWith('crm_mutate_automation',{p_org:ORG,p_actor:ACTOR,p_mode:'create',p_id:null,p_revision:null,p_fields:definition});
    });
    it('requires a current revision and matching activation receipt',async()=>{
        expect((await AutomationService.toggleAutomation(ACTOR,ID,ORG,true,'')).success).toBe(false);
        expect(mock.rpc).not.toHaveBeenCalled();
        mock.rpc.mockResolvedValue({data:{success:true,id:ID,automation:row},error:null});
        expect((await AutomationService.toggleAutomation(ACTOR,ID,ORG,true,revision)).success).toBe(false);
    });
    it('rejects invalid list counts and tenant mismatch',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,count:1,can_manage:true,automations:[{...row,organization_id:'other'}]},error:null});
        await expect(getAutomationWorkspace()).rejects.toThrow();
        mock.rpc.mockResolvedValue({data:{success:true,count:2,can_manage:true,automations:[row]},error:null});
        await expect(getAutomationWorkspace()).rejects.toThrow();
    });
    it('rejects a success history entry without a committed action',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,automation:{...row,execution_count:1,success_count:1},history:[{
            id:ID,status:'success',trigger:'deal_created',executed_at:'2026-11-30T12:00:00Z',action_count:0,reason:null
        }]},error:null});
        await expect(getAutomationHistory(ID)).rejects.toThrow();
    });
    it('uses the actual history, including failures without raw database error details',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,automation:{...row,execution_count:1,failure_count:1},history:[{
            id:ID,status:'failed',trigger:'deal_created',executed_at:'2026-11-30T12:00:00Z',action_count:0,reason:'task_write_failed'
        }]},error:null});
        const data=await getAutomationHistory(ID);
        expect(data.history[0]).toMatchObject({status:'failed',actionCount:0,error:'Não foi possível gravar todas as tarefas.'});
    });
    it('keeps the skip reason distinct from a failure or a successful write',async()=>{
        mock.rpc.mockResolvedValue({data:{success:true,automation:{...row,execution_count:1,skipped_count:1},history:[{
            id:ID,status:'skipped',trigger:'deal_created',executed_at:'2026-11-30T12:00:00Z',action_count:0,reason:'condition_not_met'
        }]},error:null});
        const result=await getAutomationHistory(ID);
        expect(result.history[0]).toMatchObject({status:'skipped',actionCount:0,error:'Condições do fluxo não atendidas pelo evento.'});
    });
    it('refuses creating, updating, activating, or reading history of time-based automations while preserving FR-37 event rules',async()=>{
        const timeBasedInput = {
            ...definition,
            trigger: { type: 'time_based', config: { dailyAt: '09:00' } },
        } as unknown as Partial<Automation>;

        const createRejected = await createAutomation(timeBasedInput);
        expect(createRejected).toEqual({
            success: false,
            error: 'Automação por tempo não está disponível nesta versão.',
        });

        const updateRejected = await updateAutomation(ID, { ...timeBasedInput, revision });
        expect(updateRejected).toEqual({
            success: false,
            error: 'Automação por tempo não está disponível nesta versão.',
        });
        expect(mock.rpc).not.toHaveBeenCalled();

        // Refuses enabling an existing legacy time_based rule without invoking crm_mutate_automation
        mock.rpc.mockResolvedValueOnce({
            data: {
                success: true,
                automation: {
                    ...row,
                    trigger: { type: 'time_based', config: { dailyAt: '09:00' } },
                },
                history: [],
            },
            error: null,
        });
        const toggleRejected = await toggleAutomation(ID, true, revision);
        expect(toggleRejected).toEqual({
            success: false,
            error: 'Automação por tempo não está disponível nesta versão.',
        });
        expect(mock.rpc).toHaveBeenCalledTimes(1);
        expect(mock.rpc).toHaveBeenCalledWith('crm_read_automations', { p_org: ORG, p_actor: ACTOR, p_id: ID });

        // Rejects time_based history entries
        mock.rpc.mockResolvedValueOnce({
            data: {
                success: true,
                automation: { ...row, execution_count: 1, skipped_count: 1 },
                history: [
                    {
                        id: ID,
                        status: 'skipped',
                        trigger: 'time_based',
                        executed_at: '2026-11-30T12:00:00Z',
                        scheduled_for: '2026-11-30',
                        action_count: 0,
                        reason: 'pending_prior_task',
                    },
                ],
            },
            error: null,
        });
        await expect(getAutomationHistory(ID)).rejects.toThrow('Execução inválida.');

        // FR-37: deal_moved rule creation and activation continue working
        const movedDefinition = {
            ...definition,
            name: 'Follow-up ao mover etapa',
            trigger: { type: 'deal_moved' as const, config: {} },
            actions: [{ type: 'create_task' as const, config: { title: 'Fazer follow-up', priority: 'high' as const, dueDays: 2 } }],
        };
        const movedRow = { ...row, ...movedDefinition, enabled: false };
        mock.rpc.mockResolvedValueOnce({ data: { success: true, id: ID, automation: movedRow }, error: null });
        const createdMoved = await createAutomation(movedDefinition);
        expect(createdMoved.success).toBe(true);

        mock.rpc
            .mockResolvedValueOnce({ data: { success: true, automation: movedRow, history: [] }, error: null })
            .mockResolvedValueOnce({ data: { success: true, id: ID, automation: { ...movedRow, enabled: true } }, error: null });
        const activatedMoved = await toggleAutomation(ID, true, revision);
        expect(activatedMoved).toMatchObject({ success: true, data: { id: ID, enabled: true, trigger: { type: 'deal_moved' } } });
    });
    it('refuses non-existent triggers and actions and no longer exposes getTemplates',async()=>{
        const unsupportedTrigger = {
            ...definition,
            trigger: { type: 'deal_stagnant', config: {} },
        } as unknown as Partial<Automation>;
        const unsupportedAction = {
            ...definition,
            actions: [{ type: 'send_email', config: { title: 'Enviar' } }],
        } as unknown as Partial<Automation>;

        expect(await createAutomation(unsupportedTrigger)).toEqual({
            success: false,
            error: 'Gatilho ou ação de automação não suportado nesta versão.',
        });
        expect(await updateAutomation(ID, { ...unsupportedAction, revision })).toEqual({
            success: false,
            error: 'Gatilho ou ação de automação não suportado nesta versão.',
        });
        expect(mock.rpc).not.toHaveBeenCalled();

        mock.rpc.mockResolvedValueOnce({
            data: {
                success: true,
                automation: { ...row, trigger: { type: 'proposal_sent', config: {} } },
                history: [],
            },
            error: null,
        });
        expect(await toggleAutomation(ID, true, revision)).toEqual({
            success: false,
            error: 'Gatilho ou ação de automação não suportado nesta versão.',
        });

        const automationsApi = await import('../src/api/automations');
        expect('getTemplates' in automationsApi).toBe(false);
        expect('getTemplates' in AutomationService).toBe(false);
    });
    it('does not query rules for a revoked session',async()=>{
        mock.session.mockRejectedValue(new Error('Unauthorized'));
        await expect(getAutomationWorkspace()).rejects.toThrow();
        expect(mock.rpc).not.toHaveBeenCalled();
    });
});
