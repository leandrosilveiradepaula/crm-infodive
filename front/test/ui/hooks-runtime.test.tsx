import { permissionsForRole } from '../../../back/src/domain/permission-matrix';
import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { Packer } from 'docx';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity } from '@crm/back/contracts/activity';
import type { ReportingDeal } from '@crm/back/contracts/analytics';
import type { AuthContextType, Profile, Role } from '@crm/back/contracts/auth';
import type { Deal, DealProduct } from '@crm/back/contracts/deal';
import type { SalesOrder, SalesOrderItem } from '@crm/back/contracts/sales';
import type { UserProfile } from '@crm/back/contracts/user';
import { AuthContext } from '@/components/providers/AuthProvider';
import { useActivities } from '@/hooks/useActivities';
import { useDeals } from '@/hooks/useDeals';
import { usePermissions } from '@/hooks/usePermissions';
import { useProposalDocx } from '@/hooks/useProposalDocx';
import { useProposalEditorState } from '@/hooks/useProposalEditorState';
import { useReports } from '@/hooks/useReports';
import { useSalesOrders } from '@/hooks/useSalesOrders';
import { useUsers } from '@/hooks/useUsers';
import type { DocxProposalInput } from '@/utils/proposalDocxBuilder';

const mocks = vi.hoisted(() => ({
    toastSuccess: vi.fn(),
    toastError: vi.fn(),
    toastLoading: vi.fn(() => 'toast-id-1'),
    saveAs: vi.fn(),

    // pipeline
    getPipelineData: vi.fn(),
    createDeal: vi.fn(),
    updateDeal: vi.fn(),
    updateDealStage: vi.fn(),
    duplicateDealEntry: vi.fn(),
    deleteDealEntry: vi.fn(),

    // activities
    getActivities: vi.fn(),
    createActivity: vi.fn(),
    updateActivity: vi.fn(),
    deleteActivity: vi.fn(),

    // sales
    getSalesOrders: vi.fn(),
    createSalesOrder: vi.fn(),
    updateSalesOrder: vi.fn(),
    updateInstallmentStatusAction: vi.fn(),

    // settings / users
    getUserProfiles: vi.fn(),
    updateUserAction: vi.fn(),

    // reports
    getDealsForReports: vi.fn(),
}));

vi.mock('sonner', () => ({
    toast: {
        success: mocks.toastSuccess,
        error: mocks.toastError,
        loading: mocks.toastLoading,
    },
}));

vi.mock('file-saver', () => ({
    saveAs: mocks.saveAs,
}));

vi.mock('@/api-clients/pipeline', () => ({
    getPipelineData: mocks.getPipelineData,
    createDeal: mocks.createDeal,
    updateDeal: mocks.updateDeal,
    updateDealStage: mocks.updateDealStage,
    duplicateDealEntry: mocks.duplicateDealEntry,
    deleteDealEntry: mocks.deleteDealEntry,
}));

vi.mock('@/api-clients/activities', () => ({
    getActivities: mocks.getActivities,
    createActivity: mocks.createActivity,
    updateActivity: mocks.updateActivity,
    deleteActivity: mocks.deleteActivity,
}));

vi.mock('@/api-clients/sales', () => ({
    getSalesOrders: mocks.getSalesOrders,
    createSalesOrder: mocks.createSalesOrder,
    updateSalesOrder: mocks.updateSalesOrder,
    updateInstallmentStatusAction: mocks.updateInstallmentStatusAction,
}));

vi.mock('@/api-clients/settings', () => ({
    getUserProfiles: mocks.getUserProfiles,
    updateUserAction: mocks.updateUserAction,
}));

vi.mock('@/api-clients/reports', () => ({
    getDealsForReports: mocks.getDealsForReports,
}));

function makeDealProduct(overrides: Partial<DealProduct> = {}): DealProduct {
    return {
        id: 'dp-1',
        organization_id: 'org-1',
        deal_id: 'deal-1',
        name: 'ThinkSystem SR650',
        category: 'Servidores',
        quantity: 2,
        unit_price: 20000,
        cost: 16000,
        margin: 20,
        is_visible_on_proposal: true,
        ...overrides,
    };
}

function makeDeal(overrides: Partial<Deal> = {}): Deal {
    return {
        id: 'deal-1',
        organization_id: 'org-1',
        title: 'Renovação Servidores',
        company: 'Acme SA',
        value: 40000,
        probability: 60,
        stage: 'proposal',
        owner: 'Ana Lima',
        owner_id: 'user-1',
        tags: ['enterprise'],
        days_in_stage: 5,
        created_at: '2026-04-01T10:00:00Z',
        deal_products: [makeDealProduct()],
        ...overrides,
    };
}

function makeActivity(overrides: Partial<Activity> = {}): Activity {
    return {
        id: 'act-1',
        type: 'call',
        title: 'Follow-up proposta',
        status: 'pending',
        priority: 'high',
        assignedTo: 'user-1',
        createdAt: '2026-05-01T10:00:00Z',
        updatedAt: '2026-05-01T10:00:00Z',
        ...overrides,
    };
}

function makeSalesOrder(overrides: Partial<SalesOrder> = {}): SalesOrder {
    return {
        id: 'so-1',
        deal_id: 'deal-1',
        status: 'pedido_gerado',
        total_value: 40000,
        created_at: '2026-05-01T10:00:00Z',
        updated_at: '2026-05-01T10:00:00Z',
        created_by: 'user-1',
        ...overrides,
    };
}

function makeUserProfile(overrides: Partial<UserProfile> = {}): UserProfile {
    return {
        id: 'user-1',
        name: 'Ana Lima',
        email: 'ana@infodive.com.br',
        role: 'vendedor',
        roles: ['vendedor'],
        status: 'active',
        lastLogin: '2026-05-01T10:00:00Z',
        avatar: '',
        ...overrides,
    };
}

function makeReportingDeal(overrides: Partial<ReportingDeal> = {}): ReportingDeal {
    return {
        id: 'rdeal-1',
        organization_id: 'org-1',
        title: 'Projeto Storage',
        company: 'Beta Corp',
        account_id: 'acc-1',
        stage: 'won',
        value: 50000,
        probability: 100,
        owner: 'Ana Lima',
        owner_id: 'user-1',
        created_at: '2026-01-10T10:00:00Z',
        won_at: '2026-02-15T10:00:00Z',
        billing_type: 'direct',
        lead_source: 'inbound',
        segment: 'enterprise',
        relationshipType: 'new',
        deal_products: [
            { id: 'rp-1', product_id: 'p-1', name: 'Storage FlashSystem', quantity: 1, unit_price: 50000 },
        ],
        ...overrides,
    };
}

function makeAuthWrapper(role: Role | null) {
    const profile: Profile | null = role
        ? {
              id: 'user-1',
              full_name: 'Usuário Teste',
              avatar_url: null,
              role,
              organization_id: 'org-1',
          }
        : null;

    const value: AuthContextType = {
        user: profile ? { id: profile.id, email: 'user@infodive.com.br' } : null,
        profile,
        loading: false,
        isAdmin: role === 'admin',
        permissions: permissionsForRole(role),
        signOut: async () => undefined,
    };

    const Wrapper = ({ children }: { children: React.ReactNode }) => (
        <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
    );

    return Wrapper;
}

describe('useDeals', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('loads deals on mount and supports create, update, stage change, duplicate, and delete', async () => {
        const initialDeal = makeDeal({ id: 'deal-1', title: 'Deal Inicial', stage: 'qualification' });
        const createdDeal = makeDeal({ id: 'deal-2', title: 'Deal Criado', stage: 'proposal' });
        const duplicatedDeal = makeDeal({ id: 'deal-3', title: 'Deal Criado (Cópia)' });

        mocks.getPipelineData
            .mockResolvedValueOnce({ deals: [initialDeal], profile: null, distributors: [], allAccounts: [] })
            .mockResolvedValueOnce({ deals: [initialDeal, createdDeal], profile: null, distributors: [], allAccounts: [] })
            .mockResolvedValueOnce({ deals: [{ ...initialDeal, stage: 'negotiation' }, createdDeal], profile: null, distributors: [], allAccounts: [] })
            .mockResolvedValueOnce({ deals: [{ ...initialDeal, title: 'Deal Editado', stage: 'negotiation' }, createdDeal], profile: null, distributors: [], allAccounts: [] })
            .mockResolvedValueOnce({ deals: [{ ...initialDeal, title: 'Deal Editado', stage: 'negotiation' }, createdDeal, duplicatedDeal], profile: null, distributors: [], allAccounts: [] });

        mocks.createDeal.mockResolvedValue(createdDeal);
        mocks.updateDealStage.mockResolvedValue(undefined);
        mocks.updateDeal.mockResolvedValue(true);
        mocks.duplicateDealEntry.mockResolvedValue(duplicatedDeal);
        mocks.deleteDealEntry.mockResolvedValue(true);

        const { result } = renderHook(() => useDeals());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.deals).toHaveLength(1);
        expect(result.current.error).toBeNull();

        await act(async () => {
            const added = await result.current.addDeal({ title: 'Deal Criado', company: 'Acme SA' }, []);
            expect(added).toEqual({ title: 'Deal Criado', company: 'Acme SA' });
        });
        expect(mocks.createDeal).toHaveBeenCalledWith({
            title: 'Deal Criado',
            company: 'Acme SA',
            products: [],
        });
        expect(result.current.deals).toHaveLength(2);

        await act(async () => {
            await result.current.updateDealStage('deal-1', 'negotiation');
        });
        expect(mocks.updateDealStage).toHaveBeenCalledWith('deal-1', 'negotiation');
        expect(result.current.deals[0].stage).toBe('negotiation');

        await act(async () => {
            const ok = await result.current.updateDeal('deal-1', { title: 'Deal Editado' });
            expect(ok).toBe(true);
        });
        expect(mocks.updateDeal).toHaveBeenCalledWith('deal-1', { title: 'Deal Editado' });
        expect(result.current.deals[0].title).toBe('Deal Editado');

        await act(async () => {
            const dup = await result.current.duplicateDeal('deal-2');
            expect(dup).toEqual(duplicatedDeal);
        });
        expect(result.current.deals).toHaveLength(3);

        await act(async () => {
            const deleted = await result.current.deleteDeal('deal-3');
            expect(deleted).toBe(true);
        });
        expect(mocks.deleteDealEntry).toHaveBeenCalledWith('deal-3');
        expect(result.current.deals.map((d) => d.id)).toEqual(['deal-1', 'deal-2']);
    });

    it('sets error state on load failure and reverts optimistic update when updateDeal fails', async () => {
        const deal = makeDeal({ id: 'deal-1', title: 'Original' });
        mocks.getPipelineData
            .mockRejectedValueOnce(new Error('Pipeline offline'))
            .mockResolvedValueOnce({ deals: [deal], profile: null, distributors: [], allAccounts: [] })
            .mockResolvedValueOnce({ deals: [deal], profile: null, distributors: [], allAccounts: [] });
        mocks.updateDeal.mockRejectedValueOnce(new Error('Falha de gravação'));
        mocks.deleteDealEntry.mockRejectedValueOnce(new Error('Sem permissão'));

        const { result } = renderHook(() => useDeals());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.error).toBe('Pipeline offline');

        await act(async () => {
            await result.current.refetch();
        });
        expect(result.current.deals[0].title).toBe('Original');

        await act(async () => {
            const updated = await result.current.updateDeal('deal-1', { title: 'Tentativa' });
            expect(updated).toBe(false);
        });
        expect(result.current.deals[0].title).toBe('Original');
        expect(result.current.error).toBe('Falha de gravação');

        await act(async () => {
            const deleted = await result.current.deleteDeal('deal-1');
            expect(deleted).toBe(false);
        });
        expect(result.current.error).toBe('Sem permissão');
        expect(result.current.deals).toHaveLength(1);
    });
});

describe('usePermissions', () => {
    it('evaluates role-based permissions accurately for admin, operations, seller, and unauthenticated from session capabilities', () => {
        const adminHook = renderHook(() => usePermissions(), { wrapper: makeAuthWrapper('admin') });
        expect(adminHook.result.current.can('settings:manage_users')).toBe(true);
        expect(adminHook.result.current.can('audit:view')).toBe(true);
        expect(
            adminHook.result.current.canAll('deals:delete', 'audit:view'),
        ).toBe(true);

        const operationsHook = renderHook(() => usePermissions(), { wrapper: makeAuthWrapper('operacoes') });
        expect(operationsHook.result.current.can('deals:delete')).toBe(false);
        expect(operationsHook.result.current.can('goals:manage')).toBe(false);
        expect(operationsHook.result.current.can('settings:manage_users')).toBe(false);
        expect(operationsHook.result.current.can('products:create')).toBe(false);
        expect(operationsHook.result.current.canAll('deals:delete', 'settings:manage_users')).toBe(false);

        const vendedorHook = renderHook(() => usePermissions(), { wrapper: makeAuthWrapper('vendedor') });
        expect(vendedorHook.result.current.can('deals:create')).toBe(true);
        expect(vendedorHook.result.current.can('products:edit')).toBe(false);
        expect(vendedorHook.result.current.can('deals:delete')).toBe(false);
        expect(vendedorHook.result.current.can('audit:view')).toBe(false);
        expect(vendedorHook.result.current.canAny('deals:delete', 'deals:edit')).toBe(true);

        const operationsReadHook = renderHook(() => usePermissions(), { wrapper: makeAuthWrapper('operacoes') });
        expect(operationsReadHook.result.current.can('clients:view_all')).toBe(true);
        expect(operationsReadHook.result.current.can('deals:create')).toBe(false);
        expect(operationsReadHook.result.current.canAny('deals:create', 'leads:create')).toBe(false);

        const guestHook = renderHook(() => usePermissions(), { wrapper: makeAuthWrapper(null) });
        expect(guestHook.result.current.can('clients:view_all')).toBe(false);
        expect(guestHook.result.current.canAny('clients:view_all', 'audit:view')).toBe(false);
    });
});

describe('useProposalEditorState', () => {
    const dealWithMix = makeDeal({
        title: 'Cluster Virtualização',
        deal_products: [
            makeDealProduct({
                id: 'p-hw',
                category: 'Servidores',
                unit_price: 30000,
                quantity: 2,
                is_optional: false,
            }),
            makeDealProduct({
                id: 'p-sw',
                category: 'Software',
                name: 'Veeam Enterprise',
                unit_price: 12000,
                quantity: 1,
                is_optional: false,
            }),
            makeDealProduct({
                id: 'p-opt',
                category: 'Serviços',
                name: 'Instalação Opcional',
                unit_price: 5000,
                quantity: 1,
                is_optional: true,
            }),
        ],
    });

    it('initializes smart sections, computes totalValue excluding optionals, and mutates state cleanly', () => {
        const { result } = renderHook(() => useProposalEditorState(dealWithMix));

        expect(result.current.totalValue).toBe(72000);
        expect(result.current.state.editableTexts.proposalTitle).toBe(
            'Proposta: Cluster Virtualização',
        );
        expect(result.current.activeSections.map((s) => s.id)).toEqual([
            'cover',
            'confidentiality',
            'differentials',
            'overview',
            'hardware',
            'software',
            'investment',
        ]);

        // Toggle section
        act(() => {
            result.current.toggleSection('custom_notes');
            result.current.toggleSection('differentials');
        });
        expect(result.current.activeSections.some((s) => s.id === 'custom_notes')).toBe(true);
        expect(result.current.activeSections.some((s) => s.id === 'differentials')).toBe(false);

        // Reorder sections
        const reversed = [...result.current.state.sections].reverse();
        act(() => {
            result.current.dispatch({ type: 'REORDER_SECTIONS', sections: reversed });
        });
        expect(result.current.state.sections[0].id).toBe('investment');

        // Text, differential, and config updates
        act(() => {
            result.current.updateText('proposalTitle', 'Proposta Executiva V2');
            result.current.updateDifferential(0, 'title', 'Engenharia Especializada');
            result.current.updateConfig({ isPriceStudy: true, showBillingInfo: false });
            result.current.updateBillingOverride('dist-1', {
                selectedCnpj: '01.234.567/0001-89',
                paymentTerms: '30 DDL',
            });
        });
        expect(result.current.state.editableTexts.proposalTitle).toBe('Proposta Executiva V2');
        expect(result.current.state.editableTexts.differentials[0].title).toBe(
            'Engenharia Especializada',
        );
        expect(result.current.state.config.isPriceStudy).toBe(true);
        expect(result.current.state.config.showBillingInfo).toBe(false);
        expect(result.current.state.config.billingOverrides['dist-1']).toEqual({
            selectedCnpj: '01.234.567/0001-89',
            selectedBranchName: '',
            paymentTerms: '30 DDL',
        });

        // Template preset 'rapido' disables confidentiality/overview/differentials + AI summary
        act(() => {
            result.current.setTemplate('rapido');
        });
        expect(result.current.state.config.template).toBe('rapido');
        expect(result.current.state.config.includeAISummary).toBe(false);
        expect(result.current.activeSections.some((s) => s.id === 'confidentiality')).toBe(false);
        expect(result.current.activeSections.some((s) => s.id === 'overview')).toBe(false);

        // Auto-optimize preserves custom_notes and enables differentials for high-value deals (> 50k)
        act(() => {
            result.current.autoOptimize();
        });
        expect(result.current.state.config.includeAISummary).toBe(true);
        expect(result.current.activeSections.some((s) => s.id === 'custom_notes')).toBe(true);
        expect(result.current.activeSections.some((s) => s.id === 'differentials')).toBe(true);

        // Reset restores initial defaults
        act(() => {
            result.current.reset();
        });
        expect(result.current.state.editableTexts.proposalTitle).toBe(
            'Proposta: Cluster Virtualização',
        );
        expect(result.current.state.config.isPriceStudy).toBe(false);
    });

    it('hydrates saved initialData and preserves saved activeSections order', () => {
        const { result } = renderHook(() =>
            useProposalEditorState(dealWithMix, {
                editableTexts: { proposalTitle: 'Título Salvo' },
                config: { allowSignature: true },
                aiSummary: 'Resumo salvo no banco.',
                activeSections: ['investment', 'cover'],
            }),
        );

        expect(result.current.state.editableTexts.proposalTitle).toBe('Título Salvo');
        expect(result.current.state.config.allowSignature).toBe(true);
        expect(result.current.state.aiSummary).toBe('Resumo salvo no banco.');
        expect(result.current.activeSections.map((s) => s.id)).toEqual(['investment', 'cover']);
    });
});

describe('useActivities', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('loads, creates, updates, and deletes activities with toast feedback', async () => {
        const first = makeActivity({ id: 'act-1', title: 'Ligação inicial' });
        const second = makeActivity({ id: 'act-2', title: 'Reunião técnica' });

        mocks.getActivities
            .mockResolvedValueOnce([first])
            .mockResolvedValueOnce([first, second])
            .mockResolvedValueOnce([first, { ...second, status: 'completed' }])
            .mockResolvedValueOnce([first]);
        mocks.createActivity.mockResolvedValue(second);
        mocks.updateActivity.mockResolvedValue(undefined);
        mocks.deleteActivity.mockResolvedValue(undefined);

        const { result } = renderHook(() => useActivities());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.activities).toEqual([first]);

        await act(async () => {
            const created = await result.current.addActivity({
                type: 'meeting',
                title: 'Reunião técnica',
                status: 'pending',
                priority: 'medium',
                assignedTo: 'user-1',
            });
            expect(created).toEqual(second);
        });
        expect(mocks.toastSuccess).toHaveBeenCalledWith('Activity created successfully');
        expect(result.current.activities).toHaveLength(2);

        await act(async () => {
            const ok = await result.current.updateActivity('act-2', { status: 'completed' });
            expect(ok).toBe(true);
        });
        expect(mocks.toastSuccess).toHaveBeenCalledWith('Activity updated successfully');

        await act(async () => {
            const ok = await result.current.deleteActivity('act-2');
            expect(ok).toBe(true);
        });
        expect(mocks.toastSuccess).toHaveBeenCalledWith('Activity deleted successfully');
        expect(result.current.activities).toEqual([first]);
    });

    it('surfaces load and mutation errors via error state and toast.error', async () => {
        mocks.getActivities.mockRejectedValueOnce(new Error('DB timeout'));
        mocks.createActivity.mockRejectedValueOnce(new Error('Validação falhou'));
        mocks.deleteActivity.mockRejectedValueOnce(new Error('Registro bloqueado'));

        const { result } = renderHook(() => useActivities());
        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(result.current.error).toBe('DB timeout');
        expect(mocks.toastError).toHaveBeenCalledWith('Failed to load activities');

        await act(async () => {
            const created = await result.current.addActivity({
                type: 'task',
                title: 'Tarefa',
                status: 'pending',
                priority: 'low',
                assignedTo: 'user-1',
            });
            expect(created).toBeNull();
        });
        expect(mocks.toastError).toHaveBeenCalledWith('Validação falhou');

        await act(async () => {
            const deleted = await result.current.deleteActivity('act-1');
            expect(deleted).toBe(false);
        });
        expect(mocks.toastError).toHaveBeenCalledWith('Registro bloqueado');
    });
});

describe('useSalesOrders', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('fetches, creates, updates orders, updates installment statuses, and handles API errors', async () => {
        const order = makeSalesOrder();
        const updatedOrder = makeSalesOrder({ status: 'nf_emitida' });
        const itemInput: Partial<SalesOrderItem>[] = [
            { product_name: 'ThinkSystem SR650', quantity: 2, unit_price: 20000, cost: 16000, margin: 20 },
        ];

        mocks.getSalesOrders
            .mockResolvedValueOnce({ success: true, data: [order] })
            .mockResolvedValueOnce({ success: false, error: 'Erro de consulta' });
        mocks.createSalesOrder
            .mockResolvedValueOnce({ success: true, data: order })
            .mockResolvedValueOnce({ success: false, error: 'Pedido duplicado' });
        mocks.updateSalesOrder
            .mockResolvedValueOnce({ success: true, data: updatedOrder })
            .mockResolvedValueOnce({ success: false, error: 'Status inválido' });
        mocks.updateInstallmentStatusAction
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false, error: 'Parcela liquidada' });

        const { result } = renderHook(() => useSalesOrders());

        await act(async () => {
            const list = await result.current.fetchSalesOrders('deal-1');
            expect(list).toEqual([order]);
        });
        expect(mocks.getSalesOrders).toHaveBeenCalledWith('deal-1');
        expect(result.current.readError).toBeNull();

        await act(async () => {
            const failedList = await result.current.fetchSalesOrders('deal-1');
            expect(failedList).toBeNull();
        });
        expect(result.current.readError).toBe('Não foi possível confirmar a lista de vendas.');

        await act(async () => {
            const created = await result.current.createSalesOrder({ deal_id: 'deal-1' }, itemInput);
            expect(created).toEqual(order);
        });
        await act(async () => {
            const failedCreate = await result.current.createSalesOrder({ deal_id: 'deal-1' }, itemInput);
            expect(failedCreate).toBeNull();
        });
        expect(result.current.error).toBe('Pedido duplicado');
        expect(mocks.toastError).toHaveBeenCalledWith('Pedido duplicado');

        await act(async () => {
            const updated = await result.current.updateSalesOrder('so-1', { status: 'nf_emitida' });
            expect(updated).toEqual(updatedOrder);
        });
        await act(async () => {
            const failedUpdate = await result.current.updateSalesOrder('so-1', { status: 'entregue' });
            expect(failedUpdate).toBeNull();
        });
        expect(mocks.toastError).toHaveBeenCalledWith('Status inválido');

        await act(async () => {
            const instOk = await result.current.updateInstallment('inst-1', 'paid');
            expect(instOk).toBe(true);
        });
        expect(mocks.updateInstallmentStatusAction).toHaveBeenCalledWith('inst-1', 'paid');

        await act(async () => {
            const instFail = await result.current.updateInstallment('inst-1', 'cancelled');
            expect(instFail).toBe(false);
        });
        expect(mocks.toastError).toHaveBeenCalledWith('Parcela liquidada');
    });
});

describe('useUsers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('loads user profiles, updates optimistically, and reverts on update error', async () => {
        const user1 = makeUserProfile({ id: 'u1', name: 'Ana Lima', role: 'vendedor' });
        const user2 = makeUserProfile({ id: 'u2', name: 'Bruno Souza', role: 'operacoes' });

        mocks.getUserProfiles
            .mockResolvedValueOnce({ success: true, data: [user1, user2] })
            .mockResolvedValueOnce({ success: true, data: [{ ...user1, role: 'admin' }, user2] });
        mocks.updateUserAction
            .mockResolvedValueOnce({ success: true })
            .mockResolvedValueOnce({ success: false, error: 'Não autorizado' });

        const { result } = renderHook(() => useUsers());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.users).toHaveLength(2);

        await act(async () => {
            const ok = await result.current.updateUser('u1', { role: 'admin' });
            expect(ok).toBe(true);
        });
        expect(result.current.users[0].role).toBe('admin');

        await act(async () => {
            const failed = await result.current.updateUser('u2', { role: 'admin' });
            expect(failed).toBe(false);
        });
        expect(result.current.error).toBe('Não autorizado');
        expect(result.current.users[1].role).toBe('operacoes');
    });
});

describe('useReports', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('fetches deals, calculates analytics stats, and filters by search, seller, stage, billing, source, and quarter', async () => {
        const deal1 = makeReportingDeal({
            id: 'd1',
            title: 'Storage Enterprise',
            company: 'Alpha Tech',
            stage: 'won',
            owner: 'Ana Lima',
            owner_id: 'u1',
            billing_type: 'direct',
            lead_source: 'inbound',
            won_at: '2026-02-10T12:00:00Z',
            value: 100000,
        });
        const deal2 = makeReportingDeal({
            id: 'd2',
            title: 'Backup Cloud',
            company: 'Omega Retail',
            stage: 'lost',
            owner: 'Carlos Dias',
            owner_id: 'u2',
            billing_type: 'indirect',
            lead_source: 'outbound',
            lost_at: '2026-08-20T12:00:00Z',
            loss_reason: 'Preço',
            value: 40000,
            probability: 0,
            deal_products: [{ id: 'p2', name: 'Veeam Cloud', quantity: 1, unit_price: 40000 }],
        });

        mocks.getDealsForReports.mockResolvedValueOnce([deal1, deal2]);

        const { result } = renderHook(() => useReports());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.error).toBeNull();
        expect(result.current.mappedDeals).toHaveLength(2);
        expect(result.current.stats?.dealMetrics.count).toBe(1);
        expect(result.current.stats?.dealMetrics.totalValue).toBe(100000);
        expect(result.current.stats?.dealMetrics.conversionRate).toBe(50);
        expect(result.current.stats?.lossReasons).toEqual([{ name: 'Preço', value: 1 }]);
        expect(result.current.allSellers.map((s) => s.name)).toEqual(['Ana Lima', 'Carlos Dias']);
        expect(result.current.allBillingTypes).toEqual(['direct', 'indirect']);
        expect(result.current.allSources).toEqual(['inbound', 'outbound']);
        expect(result.current.allStages).toEqual(['lost', 'won']);

        act(() => {
            result.current.setSearchTerm('preço');
        });
        expect(result.current.mappedDeals.map((d) => d.id)).toEqual(['d2']);

        act(() => {
            result.current.setSearchTerm('');
            result.current.setSellerFilter('u1');
            result.current.setStatusFilter('won');
            result.current.setBillingFilter('direct');
            result.current.setSourceFilter('inbound');
            result.current.setSelectedQuarters(['2026-Q1']);
        });
        expect(result.current.mappedDeals.map((d) => d.id)).toEqual(['d1']);

        act(() => {
            result.current.setSelectedQuarters(['2026-Q3']);
        });
        expect(result.current.mappedDeals).toHaveLength(0);
    });

    it('handles fetch failure by setting error and nullifying stats', async () => {
        mocks.getDealsForReports.mockRejectedValueOnce(new Error('Network down'));

        const { result } = renderHook(() => useReports());
        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(result.current.error).toBe('Não foi possível consultar os indicadores.');
        expect(result.current.stats).toBeNull();
    });
});

describe('useProposalDocx', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('rejects proposals missing content and generates + saves DOCX for valid proposals', async () => {
        const fetchMock = vi.fn().mockResolvedValue({
            ok: false,
            status: 404,
            arrayBuffer: async () => new ArrayBuffer(0),
        });
        vi.stubGlobal('fetch', fetchMock);

        const fakeBlob = new Blob(['docx-bytes'], {
            type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        });
        const toBlobSpy = vi.spyOn(Packer, 'toBlob').mockResolvedValue(fakeBlob);

        const { result } = renderHook(() => useProposalDocx());

        await act(async () => {
            await result.current.handleDownloadDocx({ title: 'Sem conteúdo' });
        });
        expect(mocks.toastError).toHaveBeenCalledWith(
            'Conteúdo da proposta não disponível para geração de DOCX.',
        );
        expect(mocks.saveAs).not.toHaveBeenCalled();

        const validProposal: DocxProposalInput = {
            id: 'prop-1',
            title: 'Proposta Infra',
            company_name: 'Acme Tech',
            products_json: [makeDealProduct()],
            content: {
                activeSections: ['cover', 'investment'],
                editableTexts: { proposalTitle: 'Infraestrutura 2026' },
                config: { includeCover: true, includeInvestment: true },
            },
        };

        await act(async () => {
            await result.current.handleDownloadDocx(validProposal);
        });

        expect(toBlobSpy).toHaveBeenCalledTimes(1);
        expect(mocks.saveAs).toHaveBeenCalledWith(fakeBlob, 'Proposta-Infodive-Acme-Tech.docx');
        expect(mocks.toastSuccess).toHaveBeenCalledWith(
            'Documento Word de Alta Fidelidade gerado!',
            { id: 'toast-id-1' },
        );
        expect(result.current.generatingDocx).toBe(false);

        toBlobSpy.mockRejectedValueOnce(new Error('Packer failure'));
        await act(async () => {
            await result.current.handleDownloadDocx(validProposal);
        });
        expect(mocks.toastError).toHaveBeenCalledWith('Falha ao gerar o Word Premium.', {
            id: 'toast-id-1',
        });
        expect(result.current.generatingDocx).toBe(false);
    });
});
