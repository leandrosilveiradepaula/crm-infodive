'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpportunityRecord, OpportunitySnapshot, OpenOpportunityStage } from '@crm/back/contracts/opportunity';
import { getOpportunities, updateOpportunity, deleteOpportunity } from '@/api-clients/opportunities';
import { usePermissions } from '@/hooks/usePermissions';
import { DealFormModal } from '@/components/pipeline/DealFormModal';
import { PageHeader } from '@/components/layout/PageHeader';
import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { FilterBar, FilterSearch, FilterSelect } from '@/components/layout/FilterBar';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { ViewToggle, type ViewMode } from '@/components/ui/ViewToggle';
import { Button } from '@/components/ui/button';
import { Pencil, Trash2 } from 'lucide-react';

export function PipelineClientPage() {
    const { can } = usePermissions();
    return can('deals:read') ? <PipelineWorkspace /> : <p role="alert" className="ds-type-body text-destructive-readable">Sem permissão para visualizar oportunidades.</p>;
}
function PipelineWorkspace() {
    const { can } = usePermissions();
    const [snapshot, setSnapshot] = useState<OpportunitySnapshot>({ deals: [], stages: [] });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [quarter, setQuarter] = useState('');
    const [view, setView] = useState<ViewMode>('cards');
    const [formOpen, setFormOpen] = useState(false);
    const [editing, setEditing] = useState<OpportunityRecord | null>(null);
    const [mutating, setMutating] = useState<string | null>(null);
    const version = useRef(0);
    const load = useCallback(async () => {
        const requestVersion = ++version.current;
        setLoading(true); setError('');
        try {
            const result = await getOpportunities({ search, quarters: quarter ? [quarter] : [] });
            if (requestVersion === version.current) setSnapshot(result);
        } catch (reason) {
            if (requestVersion === version.current) setError(reason instanceof Error ? reason.message : 'Não foi possível carregar o funil.');
        } finally { if (requestVersion === version.current) setLoading(false); }
    }, [search, quarter]);
    const invalidateRequests = useCallback(() => { ++version.current; }, []);
    useEffect(() => { void load(); return invalidateRequests; }, [load, invalidateRequests]);
    const open = (deal: OpportunityRecord) => deal.stage !== 'won' && deal.stage !== 'lost';
    const move = async (deal: OpportunityRecord, stage: OpenOpportunityStage) => {
        setMutating(deal.id); setError('');
        try { await updateOpportunity(deal.id, { stage, revision: deal.revision }); await load(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível mover a oportunidade.'); }
        finally { setMutating(null); }
    };
    const remove = async (deal: OpportunityRecord) => {
        if (!window.confirm('Excluir esta oportunidade sem vínculos?')) return;
        setMutating(deal.id); setError('');
        try { await deleteOpportunity(deal.id, deal.revision); await load(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível excluir a oportunidade.'); }
        finally { setMutating(null); }
    };
    const actions = (deal: OpportunityRecord) => <RowActionsMenu label={'Ações da oportunidade ' + deal.title} actions={[
        can('deals:edit') && open(deal) && { label: 'Editar', icon: Pencil, onAction: () => { setEditing(deal); setFormOpen(true); } },
        can('deals:delete') && open(deal) && { label: 'Excluir', destructive: true, icon: Trash2, onAction: () => void remove(deal) },
    ]} disabled={mutating === deal.id} />;
    const stageControl = (deal: OpportunityRecord) => can('deals:edit') && open(deal) ? <FilterSelect aria-label={'Etapa de ' + deal.title} disabled={mutating === deal.id} value={deal.stage} onChange={(e) => void move(deal, e.target.value as OpenOpportunityStage)}>
        {snapshot.stages.filter((stage) => stage.id !== 'won' && stage.id !== 'lost').map((stage) => <option key={stage.id} value={stage.id}>{stage.label}</option>)}
    </FilterSelect> : <span>{snapshot.stages.find((stage) => stage.id === deal.stage)?.label}</span>;
    const amount = (deal: OpportunityRecord) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: deal.currency }).format(deal.value_cents / 100);
    const year = new Date().getFullYear();
    return <WorkspaceFrame>
        <PageHeader title="Funil de Vendas" description="Acompanhe as oportunidades e suas etapas.">
            {can('deals:create') && <Button onClick={() => { setEditing(null); setFormOpen(true); }}>Nova Oportunidade</Button>}
        </PageHeader>
        <FilterBar>
            <FilterSearch aria-label="Buscar oportunidades" placeholder="Oportunidade ou empresa" value={search} onChange={(e) => setSearch(e.target.value)} />
            <FilterSelect aria-label="Período das oportunidades" value={quarter} onChange={(e) => setQuarter(e.target.value)}>
                <option value="">Todos os períodos</option>
                {[year - 1, year, year + 1].flatMap((y) => [1, 2, 3, 4].map((q) => <option key={y + '-Q' + q} value={y + '-Q' + q}>{y} — {q}º trimestre</option>))}
            </FilterSelect>
            <ViewToggle view={view} onViewChange={setView} />
        </FilterBar>
        {error && <div role="alert" className="ds-type-body text-destructive-readable">{error}<Button variant="outline" onClick={() => void load()}>Tentar novamente</Button></div>}
        {loading ? <p role="status" className="ds-type-body text-muted-foreground">Carregando oportunidades...</p> : view === 'list' ? (
            <div className="overflow-x-auto"><table aria-label="Oportunidades" className="w-full ds-type-table">
                <thead><tr><th>Título</th><th>Empresa</th><th>Etapa</th><th>Probabilidade</th><th>Valor</th><th>Dono</th><th>Estagnação</th><th>Ações</th></tr></thead>
                <tbody>{snapshot.deals.map((deal) => <tr key={deal.id}>
                    <td>{deal.title}</td><td>{deal.company}</td><td>{stageControl(deal)}</td><td>{deal.probability}%</td><td>{amount(deal)}</td><td>{deal.owner_name}</td>
                    <td>{deal.is_stagnant ? 'Estagnada' : '—'}</td><td>{actions(deal)}</td>
                </tr>)}</tbody>
            </table></div>
        ) : (
            <div className="grid gap-4 xl:grid-cols-5">{snapshot.stages.map((stage) => <section key={stage.id} aria-label={stage.label} className="rounded-[var(--radius-panel)] border border-border bg-card p-3 space-y-3">
                <h2 className="ds-type-emphasis text-foreground">{stage.label} · {stage.probability}%</h2>
                {snapshot.deals.filter((deal) => deal.stage === stage.id).map((deal) => <article key={deal.id} className="rounded-[var(--radius-panel)] border border-border p-3 space-y-2">
                    <h3 className="ds-type-emphasis text-foreground">{deal.title}</h3><p className="ds-type-body">{deal.company}</p><p className="ds-type-body">{amount(deal)}</p>
                    <p className="ds-type-metadata text-muted-foreground">{deal.owner_name}</p>
                    {deal.is_stagnant && <p className="ds-type-body text-warning-readable">Estagnada · {deal.days_in_stage} dias na etapa</p>}
                    {stageControl(deal)}{actions(deal)}
                </article>)}
            </section>)}</div>
        )}
        {!loading && snapshot.deals.length === 0 && !error && <p className="ds-type-body text-muted-foreground">Nenhuma oportunidade neste período.</p>}
        <p className="ds-type-metadata text-muted-foreground">Fechamento, propostas e demais ações serão disponibilizados em uma próxima atualização.</p>
        <DealFormModal open={formOpen} onOpenChange={setFormOpen} deal={editing} stages={snapshot.stages} onSaved={() => void load()} />
    </WorkspaceFrame>;
}
