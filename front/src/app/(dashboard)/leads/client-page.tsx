'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Lead } from '@crm/back/contracts/lead';
import { LeadCard } from '@/components/leads/LeadCard';
import { LeadsTable } from '@/components/leads/LeadsTable';
import { LeadFormModal } from '@/components/leads/LeadFormModal';
import { LeadConversionModal } from '@/components/leads/LeadConversionModal';
import { deleteLead, getLeads } from '@/api-clients/leads';
import { usePermissions } from '@/hooks/usePermissions';
import { AlertCircle, Loader2, Plus, Users, Target, TrendingUp, Zap } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ViewToggle, type ViewMode } from '@/components/ui/ViewToggle';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { FilterBar, FilterSearch, FilterControls, FilterSelect } from '@/components/layout/FilterBar';
import { DirectoryResults } from '@/components/layout/DirectoryResults';
import { WorkspaceFrame, DirectoryCardGrid } from '@/components/layout/WorkspaceComposition';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';

interface LeadsClientPageProps {
    initialLeads?: Lead[];
}

export function LeadsClientPage({ initialLeads }: LeadsClientPageProps) {
    const { can } = usePermissions();
    if (!can('leads:read')) {
        return (
            <WorkspaceFrame className="flex-1">
                <PageHeader title="Gestão de Leads" description="Capture, qualifique e converta interessados em clientes." />
                <p role="alert" className="ds-type-body text-destructive-readable">
                    Sem permissão para visualizar Leads.
                </p>
            </WorkspaceFrame>
        );
    }
    return <LeadsWorkspace initialLeads={initialLeads} />;
}

function LeadsWorkspace({ initialLeads }: LeadsClientPageProps) {
    const { can } = usePermissions();
    const canCreate = can('leads:create');
    const canEdit = can('leads:edit');
    const canDelete = can('leads:delete');

    const [leads, setLeads] = useState<Lead[]>(initialLeads ?? []);
    const [loading, setLoading] = useState(initialLeads === undefined);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterStatus, setFilterStatus] = useState('all');
    const [filterInterest, setFilterInterest] = useState('all');
    const [view, setView] = useState<ViewMode>('list');

    // Modal States
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [isConversionOpen, setIsConversionOpen] = useState(false);
    const [selectedLead, setSelectedLead] = useState<Lead | undefined>(undefined);

    const fetchLeads = useCallback(async () => {
        setLoading(true);
        setErrorMsg(null);
        try {
            setLeads(await getLeads());
        } catch (reason: unknown) {
            setErrorMsg(reason instanceof Error && reason.message ? reason.message : 'Não foi possível carregar os leads.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (initialLeads === undefined) {
            void fetchLeads();
        }
    }, [fetchLeads, initialLeads]);

    // Advanced Metrics
    const topInterest = Object.entries(
        leads.reduce((acc, l) => {
            if (l.interest) acc[l.interest] = (acc[l.interest] || 0) + 1;
            return acc;
        }, {} as Record<string, number>)
    ).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

    const topCity = Object.entries(
        leads.reduce((acc, l) => {
            if (l.city) acc[l.city] = (acc[l.city] || 0) + 1;
            return acc;
        }, {} as Record<string, number>)
    ).sort((a, b) => b[1] - a[1])[0]?.[0] || 'N/A';

    // Unique Interests for filter
    const uniqueInterests = Array.from(new Set(leads.map(l => l.interest).filter(Boolean))).sort();

    const filteredLeads = leads.filter(lead => {
        const matchesSearch = (lead.contact_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (lead.company || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (lead.email || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchesStatus = filterStatus === 'all' || lead.status === filterStatus;
        const matchesInterest = filterInterest === 'all' || lead.interest === filterInterest;
        return matchesSearch && matchesStatus && matchesInterest;
    });

    const clearFilters = () => { setSearchTerm(''); setFilterStatus('all'); setFilterInterest('all'); };

    const handleEdit = (lead: Lead) => {
        setActionError(null);
        setSelectedLead(lead);
        setIsFormOpen(true);
    };

    const handleConvert = (lead: Lead) => {
        setActionError(null);
        setSelectedLead(lead);
        setIsConversionOpen(true);
    };

    const handleSaved = (saved: Lead, isEdit: boolean) => {
        setActionError(null);
        setLeads((current) => (
            isEdit
                ? current.map((item) => (item.id === saved.id ? saved : item))
                : [saved, ...current.filter((item) => item.id !== saved.id)]
        ));
        toast.success(isEdit ? 'Lead atualizado com sucesso!' : 'Lead cadastrado com sucesso!');
    };

    const handleDelete = async (lead: Lead) => {
        setActionError(null);
        if (!confirm(`Tem certeza que deseja apagar o lead "${lead.contact_name}"?`)) return;
        try {
            await deleteLead(lead.id);
            setLeads((current) => current.filter((item) => item.id !== lead.id));
            toast.success('Lead excluído com sucesso!');
        } catch (reason: unknown) {
            const message = reason instanceof Error && reason.message ? reason.message : 'Não foi possível excluir o lead.';
            setActionError(message);
            toast.error(message);
        }
    };

    const handleCloseForm = () => {
        setIsFormOpen(false);
        setSelectedLead(undefined);
    };

    const handleCloseConversion = () => {
        setIsConversionOpen(false);
        setSelectedLead(undefined);
    };

    const stats: StatItem[] = [
        {
            label: "Total de Leads",
            value: leads.length,
            description: "Base completa",
            icon: Users,
            tone: 'primary',
        },
        {
            label: "Interesse Principal",
            value: topInterest,
            description: "Maior volume",
            icon: Target,
            tone: 'success',
        },
        {
            label: "Cidade Principal",
            value: topCity,
            description: "Localização chave",
            icon: TrendingUp,
            tone: 'info',
        },
        {
            label: "Novos (Mês)",
            value: leads.filter(l => {
                const d = new Date(l.created_at);
                const now = new Date();
                return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
            }).length,
            description: "Aquisição recente",
            icon: Zap,
            tone: 'primary',
        }
    ];

    const hasFilters = searchTerm !== '' || filterStatus !== 'all' || filterInterest !== 'all';

    return (
        <WorkspaceFrame className="flex-1">
            <PageHeader
                title="Gestão de Leads"
                description="Capture, qualifique e converta interessados em clientes."
            >
                {canCreate && (
                    <Button onClick={() => { setSelectedLead(undefined); setIsFormOpen(true); }} size="lg">
                        <Plus />
                        Novo Lead
                    </Button>
                )}
            </PageHeader>

            <p className="ds-type-body text-muted-foreground">
                A conversão de leads está temporariamente indisponível.
            </p>

            <StatsGrid density="directory" items={stats} />

            <FilterBar density="directory">
                <FilterSearch
                    aria-label="Buscar leads"
                    placeholder="Buscar leads por nome, empresa ou email..."
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                />
                <FilterControls>
                    <FilterSelect
                        aria-label="Filtrar leads por status"
                        value={filterStatus}
                        onChange={e => setFilterStatus(e.target.value)}
                    >
                        <option value="all">Status: Todos</option>
                        <option value="Novo">Novo</option>
                        <option value="Qualificado">Qualificado</option>
                        <option value="Convertido">Convertido</option>
                        <option value="Perdido">Perdido</option>
                    </FilterSelect>

                    <FilterSelect
                        aria-label="Filtrar leads por interesse"
                        value={filterInterest}
                        onChange={e => setFilterInterest(e.target.value)}
                    >
                        <option value="all">Interesse: Todos</option>
                        {uniqueInterests.map(interest => (
                            <option key={interest} value={interest || ''}>{interest}</option>
                        ))}
                    </FilterSelect>

                    <ViewToggle view={view} onViewChange={setView} />
                </FilterControls>
            </FilterBar>

            {actionError && (
                <p role="alert" className="ds-type-body text-destructive-readable">
                    {actionError}
                </p>
            )}

            {loading ? (
                <div role="status" className="flex items-center justify-center gap-2 p-8 text-muted-foreground ds-type-body">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <span>Carregando leads...</span>
                </div>
            ) : errorMsg ? (
                <div role="alert" className="flex flex-col items-center gap-3 p-8 text-center bg-muted/10 rounded-[var(--radius-panel)] border border-border">
                    <AlertCircle className="h-8 w-8 text-destructive-readable" />
                    <p className="text-body-ui font-bold text-destructive-readable">Erro ao carregar leads</p>
                    <p className="text-metadata-ui text-muted-foreground">{errorMsg}</p>
                    <Button variant="outline" size="sm" onClick={() => void fetchLeads()}>Tentar novamente</Button>
                </div>
            ) : (
                <>
                    <DirectoryResults shown={filteredLeads.length} total={leads.length} hasFilters={hasFilters} onReset={clearFilters} resetLabel="Limpar filtros de leads" />

                    {filteredLeads.length > 0 && (view === 'cards' ? (
                        <DirectoryCardGrid>
                            {filteredLeads.map(lead => (
                                <LeadCard
                                    key={lead.id}
                                    lead={lead}
                                    canEdit={canEdit}
                                    canDelete={canDelete}
                                    onEdit={handleEdit}
                                    onDelete={handleDelete}
                                    onConvert={handleConvert}
                                />
                            ))}
                        </DirectoryCardGrid>
                    ) : (
                        <LeadsTable
                            leads={filteredLeads}
                            canEdit={canEdit}
                            canDelete={canDelete}
                            onEdit={handleEdit}
                            onDelete={handleDelete}
                            onConvert={handleConvert}
                        />
                    ))}

                    {filteredLeads.length === 0 && (
                        <PremiumEmptyState
                            icon={Users}
                            title="Nenhum lead encontrado"
                            description={leads.length === 0 ? 'Cadastre o primeiro lead para começar a qualificação.' : 'Ajuste ou limpe os filtros para ver outros leads.'}
                            actionLabel={leads.length === 0 && canCreate ? 'Novo lead' : undefined}
                            onAction={leads.length === 0 && canCreate ? () => { setSelectedLead(undefined); setIsFormOpen(true); } : undefined}
                        />
                    )}
                </>
            )}

            <LeadFormModal
                isOpen={isFormOpen}
                onClose={handleCloseForm}
                onSaved={handleSaved}
                lead={selectedLead}
            />

            {selectedLead && (
                <LeadConversionModal
                    isOpen={isConversionOpen}
                    onClose={handleCloseConversion}
                    onConverted={() => void fetchLeads()}
                    lead={selectedLead}
                />
            )}
        </WorkspaceFrame>
    );
}
