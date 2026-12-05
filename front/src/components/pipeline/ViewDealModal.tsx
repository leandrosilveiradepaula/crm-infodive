'use client';

import React, { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
    X, Save, Package, DollarSign, FileText, Building2,
    Edit2, Scroll, CheckSquare, Copy, LayoutDashboard,
} from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { toast } from 'sonner';

import type { Deal } from '@/types/deal';
import type { Account } from '@/types/account';
import type { Proposal } from '@/types/proposal';
import { getDealDetails } from '@/api-clients/pipeline';
import { DealProductsTab } from './DealProductsTab';
import { PartnersTab } from './tabs/PartnersTab';
import { StakeholdersTab } from './tabs/StakeholdersTab';
import { OverviewTab } from './tabs/OverviewTab';
import { HistoryTab } from './tabs/HistoryTab';
import { FilesTab } from './tabs/FilesTab';
import { DealDoctorFinal } from './ai/DealDoctorFinal';
import { RiskRadar } from './ai/RiskRadar';
import { DealSuggestedActions } from './ai/DealSuggestedActions';
import { ProposalsTab } from '../proposals/ProposalsTab';
import { SmartTimeline } from '../omnichannel/SmartTimeline';
import { formatCurrency } from '@/utils/format';
import { calculateDealValue } from '@/utils/dealCalculations';
import { DealActivityTimeline } from './DealActivityTimeline';
import { DEAL_STAGE_OPTIONS, useDealModalController } from './useDealModalController';
import { DealForecastFields, DealLostFeedbackSection, DealPortalAndTags, DealTagsSection } from './DealFinancialControls';
import { DealSubModals } from './DealSubModals';

// All sections remain mounted under the same existing Radix Tabs instance.
const secondaryTabs = [
    { value: 'partners', label: 'Parceiros' },
    { value: 'stakeholders', label: 'Clientes' },
    { value: 'documents', label: 'Documentos' },
    { value: 'omnichannel', label: 'Comunicações' },
    { value: 'history', label: 'Histórico' },
] as const;

interface ViewDealModalProps {
    deal: Deal;
    isOpen: boolean;
    onClose: () => void;
    distributors?: Account[];
    allAccounts?: Account[];
    initialTab?: string;
}

export function ViewDealModal({
    deal: initialDeal,
    isOpen,
    onClose,
    distributors = [],
    allAccounts = [],
    initialTab = 'overview',
}: ViewDealModalProps) {
    const router = useRouter();
    const returnFocusRef = useRef<HTMLElement | null>(null);
    const refreshCallbackRef = useRef<() => void>(() => {});

    const controller = useDealModalController({
        initialDeal,
        isOpen,
        initialTab,
        onClose,
        onRequestProductsRefresh: () => refreshCallbackRef.current(),
    });

    const {
        deal, setDeal, activeTab, setActiveTab, isEditing, setIsEditing,
        isLoading, isProductsLoading, setIsProductsLoading, accounts, allContacts,
        formData, setFormData, proposalsRefreshKey,
        setShowContractBuilder, setShowHandoverModal,
        setFocusedProposal, setShowViewProposalModal,
        handleAccountChange, handleSave, handleDuplicate, handleStageChange,
    } = controller;

    const handleProductsUpdate = async () => {
        try {
            setIsProductsLoading(true);
            const freshDeal = await getDealDetails(deal.id);
            if (freshDeal) {
                setDeal((prev) => ({
                    ...prev,
                    ...freshDeal,
                    deal_products: freshDeal.deal_products || [],
                    value: freshDeal.value,
                    account_id: freshDeal.account_id || prev.account_id,
                    client_contact_id: freshDeal.client_contact_id || prev.client_contact_id,
                    commission_deduction: prev.commission_deduction ?? freshDeal.commission_deduction,
                    owner_profile: freshDeal.owner_profile || prev.owner_profile,
                }));
                setFormData((prev) => ({ ...prev, value: freshDeal.value }));
            }
        } catch {
            toast.error('Erro ao atualizar produtos da oportunidade.');
        } finally {
            setIsProductsLoading(false);
        }
    };

    useEffect(() => {
        refreshCallbackRef.current = handleProductsUpdate;
    });

    // Modal content is portalled to document.body. Inert the underlying
    // application shell while the opportunity dialog is open so background
    // actions cannot receive focus or be evaluated as foreground controls.
    useEffect(() => {
        if (!isOpen) return;
        const shell = document.querySelector<HTMLElement>('[data-slot="crm-dashboard-shell"]');
        if (!shell) return;
        const wasInert = shell.inert;
        shell.inert = true;
        return () => { shell.inert = wasInert; };
    }, [isOpen]);

    if (!isOpen) return null;

    const pricedProductTotal = calculateDealValue(deal.deal_products || []);
    const estimatedValue = typeof deal.value === 'number' && Number.isFinite(deal.value) ? deal.value : null;
    const hasPricedItems = Array.isArray(deal.deal_products) && deal.deal_products.length > 0;
    const pricingMismatch = !isProductsLoading && estimatedValue !== null && hasPricedItems &&
        Math.abs(estimatedValue - pricedProductTotal) > 0.01;

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent
                data-qa-region="deal-dialog"
                placement="opportunity"
                showCloseButton={false}
                aria-label={`Detalhes da oportunidade: ${deal.title}`}
                aria-labelledby={undefined}
                aria-describedby={undefined}
                onOpenAutoFocus={() => {
                    const focused = document.activeElement;
                    if (focused instanceof HTMLElement && focused !== document.body && !focused.closest('[role="dialog"]')) {
                        returnFocusRef.current = focused;
                    }
                }}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    const opener = returnFocusRef.current;
                    returnFocusRef.current = null;
                    requestAnimationFrame(() => {
                        if (opener?.isConnected && !opener.closest('[inert], [aria-hidden="true"]')) {
                            opener.focus({ preventScroll: true });
                        }
                    });
                }}
                className="w-[var(--ds-deal-dialog-responsive-width)] max-w-[var(--ds-deal-dialog-responsive-width)] h-[var(--ds-deal-dialog-height)] rounded-[var(--ds-deal-dialog-radius)] p-0 gap-0 bg-card border-border text-foreground overflow-hidden flex flex-col"
            >
                {/* Header */}
                <div data-qa-region="deal-header" className="ds-deal-header border-b border-border bg-card">
                    <div className="flex min-w-0 items-center gap-3">
                        <div className={`shrink-0 rounded-[var(--radius-panel)] p-[var(--ds-deal-header-icon-padding)] flex items-center justify-center shadow-control-ui ${deal.stage === 'won' ? 'bg-success-subtle text-success-readable' :
                            deal.stage === 'lost' ? 'bg-destructive-subtle text-destructive-readable' : 'bg-primary/20 text-info'
                            }`}>
                            <DollarSign className="size-[var(--ds-nav-icon-size)]" />
                        </div>
                        <div className="min-w-0">
                            <DialogTitle className={isEditing ? 'sr-only' : 'ds-type-section-title text-foreground'}>
                                {isEditing ? formData.title : deal.title}
                            </DialogTitle>
                            <DialogDescription className="sr-only">
                                Visualizar e editar detalhes da oportunidade
                            </DialogDescription>
                            {isEditing && (
                                <Input
                                    aria-label="Título da oportunidade"
                                    value={formData.title}
                                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                                    className="w-[var(--ds-deal-title-edit-width)] max-w-full border-border bg-muted/50 ds-type-section-title"
                                />
                            )}
                            <div className="mt-1 flex flex-wrap items-center gap-2 ds-type-label text-muted-foreground">
                                <Building2 className="w-3.5 h-3.5 text-info/60 shrink-0" />
                                {isEditing ? (
                                    <Select value={formData.account_id || 'none'} onValueChange={handleAccountChange}>
                                        <SelectTrigger aria-label="Empresa vinculada" className="h-7 py-0 px-2 text-metadata-ui border-border/60 bg-muted/30 hover:bg-muted/50 transition-colors max-w-[var(--ds-deal-account-select-width)] rounded-[var(--radius-control)]">
                                            <SelectValue placeholder="Vincular Empresa..." />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-[var(--radius-panel)] border-border/60 shadow-overlay-ui max-h-[300px]">
                                            <SelectItem value="none" className="text-muted-foreground italic">Sem empresa vinculada</SelectItem>
                                            {accounts.map((acc) => (
                                                <SelectItem key={acc.id} value={acc.id} className="text-metadata-ui font-medium">{acc.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                ) : (
                                    <span className="text-muted-foreground font-medium">{deal.company || 'Sem empresa vinculada'}</span>
                                )}
                                <span aria-hidden="true" className="hidden sm:inline text-muted-foreground/30 px-1">|</span>
                                <span className="sr-only sm:not-sr-only ds-type-metadata-emphasis ds-case-default tracking-normal text-muted-foreground">ID: #{deal.id.slice(0, 8)}</span>
                            </div>
                        </div>
                    </div>

                    <div className="ds-deal-header-actions flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-2">
                            <span className="ds-type-metadata-emphasis text-muted-foreground">Etapa</span>
                            <Select value={deal.stage} onValueChange={handleStageChange}>
                                <SelectTrigger aria-label="Alterar etapa da oportunidade" className="w-[var(--ds-deal-stage-select-width)] max-w-full border-border bg-surface ds-type-control">
                                    <SelectValue placeholder="Selecionar etapa" />
                                </SelectTrigger>
                                <SelectContent>
                                    {DEAL_STAGE_OPTIONS.map((stage) => (
                                        <SelectItem key={stage.id} value={stage.id}>{stage.label}</SelectItem>
                                    ))}
                                    {!DEAL_STAGE_OPTIONS.some((s) => s.id === deal.stage) && (
                                        <SelectItem value={deal.stage}>{deal.stage}</SelectItem>
                                    )}
                                </SelectContent>
                            </Select>
                        </div>
                        <Button variant="outline" size="sm" disabled={isLoading} onClick={() => isEditing ? handleSave() : setIsEditing(true)} className="ds-type-control">
                            {isEditing ? <Save className="h-4 w-4" /> : <Edit2 className="h-4 w-4" />}
                            {isEditing ? 'Salvar' : 'Editar'}
                        </Button>
                        <Button variant="ghost" size="icon" disabled={isLoading} onClick={handleDuplicate} aria-label="Duplicar oportunidade" title="Duplicar oportunidade">
                            <Copy className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Fechar detalhes da oportunidade">
                            <X className="h-5 w-5" />
                        </Button>
                    </div>
                </div>

                {/* Main Content Grid */}
                <div className="ds-deal-body">
                    <div className="ds-deal-main flex flex-col border-r border-border bg-background">
                        <Tabs defaultValue="overview" value={activeTab} onValueChange={setActiveTab} className="flex-1 min-h-0 min-w-0 flex flex-col">
                            <div data-qa-region="deal-tabs" className="ds-deal-tabbar border-b border-border bg-surface">
                                <div className="ds-deal-tabs-row">
                                    <TabsList aria-label="Seções principais da oportunidade" className="ds-deal-tablist grid w-full gap-[var(--ds-deal-tabs-gap)] border-0 bg-surface-subtle p-0">
                                        {[
                                            { id: 'overview', label: 'Resumo', icon: LayoutDashboard },
                                            { id: 'products', label: 'Produtos', icon: Package },
                                            { id: 'proposals', label: 'Propostas', icon: FileText },
                                        ].map((tab) => (
                                            <TabsTrigger
                                                key={tab.id}
                                                value={tab.id}
                                                data-section-selected={activeTab === tab.id}
                                                aria-selected={activeTab === tab.id}
                                                style={{
                                                    backgroundColor: activeTab === tab.id ? 'var(--primary)' : 'transparent',
                                                    color: activeTab === tab.id ? 'var(--primary-foreground)' : 'var(--foreground)',
                                                    boxShadow: 'none',
                                                    transition: 'none',
                                                }}
                                                className="text-label-ui font-medium normal-case tracking-normal text-foreground data-[state=active]:text-primary-foreground"
                                            >
                                                <tab.icon className="hidden h-4 w-4 shrink-0 sm:inline" aria-hidden="true" />
                                                <span className="min-w-0 break-words">{tab.label}</span>
                                            </TabsTrigger>
                                        ))}
                                    </TabsList>
                                    <Select value={secondaryTabs.some((tab) => tab.value === activeTab) ? activeTab : ''} onValueChange={setActiveTab}>
                                        <SelectTrigger aria-label="Outras seções da oportunidade" data-qa-region="deal-more-sections" className="ds-deal-more-trigger ds-type-control border-border bg-card text-foreground">
                                            <SelectValue placeholder="Mais seções" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {secondaryTabs.map((tab) => (
                                                <SelectItem key={tab.value} value={tab.value}>{tab.label}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="flex-1 overflow-hidden relative">
                                <div className="absolute inset-0 flex flex-col">
                                    <TabsContent value="overview" className="ds-deal-content-scroll mt-0 overflow-y-auto custom-scrollbar flex-1 h-full w-full">
                                        <OverviewTab
                                            deal={deal}
                                            onViewStakeholders={() => setActiveTab('stakeholders')}
                                            onViewProducts={() => setActiveTab('products')}
                                            onViewCommunications={() => setActiveTab('omnichannel')}
                                        />
                                    </TabsContent>

                                    <TabsContent value="proposals" className="mt-0 flex flex-col flex-1 h-full w-full overflow-hidden">
                                        <ProposalsTab
                                            key={proposalsRefreshKey}
                                            dealId={deal.id}
                                            onGenerate={() => router.push(`/pipeline/proposals/editor/${deal.id}`)}
                                            onView={(proposal) => {
                                                setFocusedProposal({ ...proposal, dealTitle: deal.title, company: deal.company, customer_name: deal.company } as Proposal);
                                                setShowViewProposalModal(true);
                                            }}
                                        />
                                    </TabsContent>

                                    <DealProductsTab deal={deal} setDeal={setDeal} isEditing={isEditing} setIsEditing={setIsEditing} distributors={distributors} isLoading={isProductsLoading} />

                                    {activeTab === 'partners' && (
                                        <section data-qa-secondary-section="partners" role="region" aria-label="Parceiros" tabIndex={0} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ds-deal-content-scroll m-0 flex-1 min-h-0 overflow-y-auto custom-scrollbar h-full">
                                            <PartnersTab deal={deal} isEditing={isEditing} distributors={distributors} allAccounts={allAccounts} allContacts={allContacts} />
                                        </section>
                                    )}
                                    {activeTab === 'omnichannel' && (
                                        <section data-qa-secondary-section="omnichannel" role="region" aria-label="Comunicações" tabIndex={0} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ds-deal-content-scroll m-0 flex-1 min-h-0 overflow-y-auto custom-scrollbar h-full">
                                            <SmartTimeline dealId={deal.id} />
                                        </section>
                                    )}
                                    {activeTab === 'stakeholders' && (
                                        <section data-qa-secondary-section="stakeholders" role="region" aria-label="Clientes" tabIndex={0} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ds-deal-content-scroll m-0 flex-1 min-h-0 overflow-y-auto custom-scrollbar h-full">
                                            <StakeholdersTab deal={isEditing ? { ...deal, account_id: formData.account_id } : deal} setDeal={setDeal} isEditing={isEditing} allContacts={allContacts} />
                                        </section>
                                    )}
                                    {activeTab === 'documents' && (
                                        <section data-qa-secondary-section="documents" role="region" aria-label="Documentos" tabIndex={0} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring m-0 flex-1 min-h-0 overflow-hidden h-full">
                                            <FilesTab deal={deal} />
                                        </section>
                                    )}
                                    {activeTab === 'history' && (
                                        <section data-qa-secondary-section="history" role="region" aria-label="Histórico" tabIndex={0} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ds-deal-content-scroll m-0 flex-1 min-h-0 overflow-y-auto custom-scrollbar h-full">
                                            <HistoryTab deal={deal} />
                                        </section>
                                    )}
                                </div>
                            </div>
                        </Tabs>
                    </div>

                    {/* Sidebar Command Center */}
                    <aside data-qa-region="deal-sidebar" className="ds-deal-inspector border-l border-border bg-card antialiased">
                        <div className="ds-deal-inspector-content flex-1 overflow-y-auto custom-scrollbar">
                            <section data-qa-region="deal-financial" className="ds-panel-financial ds-deal-financial">
                                <h3 className="ds-type-emphasis text-foreground">Valores e previsão</h3>
                                <dl className="mt-3 grid gap-3">
                                    <div className="flex items-baseline justify-between gap-3">
                                        <dt className="ds-type-label text-muted-foreground">Valor estimado</dt>
                                        <dd className="ds-type-emphasis text-foreground">
                                            {estimatedValue === null ? 'Não informado' : formatCurrency(estimatedValue)}
                                        </dd>
                                    </div>
                                    <div className="flex items-baseline justify-between gap-3">
                                        <dt className="ds-type-label text-muted-foreground">Valor calculado dos itens</dt>
                                        <dd className="ds-type-emphasis text-foreground">
                                            {isProductsLoading ? 'Carregando…' : hasPricedItems ? formatCurrency(pricedProductTotal) : 'Sem itens'}
                                        </dd>
                                    </div>
                                </dl>
                                {pricingMismatch && (
                                    <div data-qa-region="deal-pricing-discrepancy" role="note" className="mt-3 rounded-[var(--radius-control)] border border-warning/30 bg-warning-subtle p-3">
                                        <p className="ds-type-label text-warning-readable">
                                            O valor estimado difere do valor calculado dos itens. Confira os preços antes de preparar uma proposta.
                                        </p>
                                        <Button type="button" size="sm" variant="outline" className="mt-2 ds-type-control" onClick={() => setActiveTab('products')}>
                                            Revisar itens
                                        </Button>
                                    </div>
                                )}
                                <DealForecastFields deal={deal} formData={formData} setFormData={setFormData} isEditing={isEditing} onStartEditing={() => setIsEditing(true)} />
                            </section>

                            <section data-qa-region="deal-recent-activities" className="ds-deal-inspector-section">
                                <div className="mb-3 flex items-center justify-between gap-2">
                                    <h3 className="ds-type-emphasis text-foreground">Atividades recentes</h3>
                                    <Button type="button" size="sm" variant="ghost" className="ds-type-label" onClick={() => setActiveTab('history')}>Ver histórico</Button>
                                </div>
                                <DealActivityTimeline deal={deal} compact />
                            </section>

                            <DealLostFeedbackSection deal={deal} />

                            <div className="space-y-6">
                                <div data-qa-region="deal-doctor">
                                    <DealDoctorFinal
                                        deal={deal}
                                        onClose={() => {}}
                                        onAnalysisComplete={(analysis) => {
                                            setDeal((prev) => ({
                                                ...prev,
                                                health_score: analysis.healthScore,
                                                health_trend: analysis.trend,
                                                risk_factors: analysis.riskFactors,
                                            }));
                                        }}
                                    />
                                </div>
                                <div className="h-px bg-surface-subtle" />
                                <div data-qa-region="deal-risk"><RiskRadar deal={deal} /></div>
                                <div className="h-px bg-surface-subtle" />
                                <div data-qa-region="deal-actions"><DealSuggestedActions dealId={deal.id} /></div>
                            </div>

                            <div className="ds-panel-highlight p-4 border relative overflow-hidden group">
                                <DealPortalAndTags deal={deal} />
                            </div>

                            <DealTagsSection tags={deal.tags} />
                        </div>

                        <div className="ds-deal-inspector-footer border-t border-border bg-card space-y-3">
                            <div className="flex gap-2">
                                <button onClick={() => router.push(`/pipeline/proposals/editor/${deal.id}`)} className="flex-1 bg-muted/50 hover:bg-muted/50 text-foreground py-3 px-4 rounded-[var(--radius-panel)] font-bold text-metadata-ui transition-colors flex items-center justify-center gap-2 border border-border hover:border-info/40">
                                    <FileText className="h-4 w-4 text-info" />
                                    Proposta
                                </button>
                                <button onClick={() => setShowContractBuilder(true)} className="flex-1 bg-muted/50 hover:bg-muted/50 text-foreground py-3 px-4 rounded-[var(--radius-panel)] font-bold text-metadata-ui transition-colors flex items-center justify-center gap-2 border border-border hover:border-success/40">
                                    <Scroll className="h-4 w-4 text-success-readable" />
                                    Contrato
                                </button>
                            </div>
                            {deal.stage === 'won' && (
                                <button onClick={() => setShowHandoverModal(true)} className="w-full py-3 bg-success-subtle hover:bg-success-subtle text-success-readable rounded-[var(--radius-panel)] font-bold text-metadata-ui transition-colors flex items-center justify-center gap-2 border border-success/30">
                                    <CheckSquare className="h-4 w-4" />
                                    Iniciar Handover Técnico
                                </button>
                            )}
                        </div>
                    </aside>
                </div>

                <DealSubModals controller={controller} distributors={distributors} onContractSaved={() => router.refresh()} />
            </DialogContent>
        </Dialog>
    );
}
