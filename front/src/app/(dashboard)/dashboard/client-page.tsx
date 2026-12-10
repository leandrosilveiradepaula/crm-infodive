'use client';

import { PermissionGate } from '@/components/auth/PermissionGate';
import { useState, useMemo } from 'react';
import type { DashboardRecentDeal } from '@crm/back/contracts/deal';
import { reorderVisibleDashboardWidgets } from '@/lib/dashboard-layout';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { X, Settings, RotateCcw, GripHorizontal, CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { WorkspaceFrame, WorkspaceGrid, WorkspacePanel, type WorkspaceSpan } from '@/components/layout/WorkspaceComposition';

// Widget Imports
import { StatsWidget } from '@/components/dashboard/StatsWidget';
import { SalesChartWidget } from '@/components/dashboard/SalesChartWidget';
import { RecentDealsWidget } from '@/components/dashboard/RecentDealsWidget';
import { TopPerformersWidget } from '@/components/dashboard/TopPerformersWidget';
import { FunnelWidget } from '@/components/dashboard/FunnelWidget';
import { HealthWidget } from '@/components/dashboard/HealthWidget';
import { TasksWidget } from '@/components/dashboard/TasksWidget';
import { ContactSuggestionsWidget } from '@/components/email/ContactSuggestionsWidget';
import { AiActionsWidget } from '@/components/dashboard/AiActionsWidget';
import { PageHeader } from '@/components/layout/PageHeader';
import { calculateDashboardMetrics, reportingQuarter, type DashboardMetrics, type ReportingDeal } from '@crm/back/contracts/analytics';

interface DashboardWidget {
    id: string;
    isVisible: boolean;
    span: WorkspaceSpan;
}

// Keep the same widgets and explicit order for keyboard and drag navigation.
const DEFAULT_LAYOUT: DashboardWidget[] = [
    { id: 'stats', isVisible: true, span: 'full' },
    { id: 'chart', isVisible: true, span: 'main' },
    { id: 'funnel', isVisible: true, span: 'aside' },
    { id: 'tasks', isVisible: true, span: 'half' },
    { id: 'recent_deals', isVisible: true, span: 'half' },
    { id: 'performers', isVisible: true, span: 'half' },
    { id: 'health', isVisible: true, span: 'half' },
    { id: 'ai_actions', isVisible: true, span: 'half' },
    { id: 'ai_suggestions', isVisible: true, span: 'half' }
];

interface DashboardUpcomingTask {
    id: string;
    title: string;
    dueDate?: string | null;
    priority?: string | null;
    status?: string | null;
}

interface DashboardClientPageProps {
    initialMetrics: DashboardMetrics;
    initialRecentDeals: DashboardRecentDeal[];
    initialTasks: DashboardUpcomingTask[];
    initialDeals: ReportingDeal[];
}

export const DashboardClientPage = ({ initialRecentDeals, initialDeals }: DashboardClientPageProps) => {
    const recentDeals = initialRecentDeals || [];

    // Layout Config State
    const [widgets, setWidgets] = useState<DashboardWidget[]>(DEFAULT_LAYOUT);
    const [showConfig, setShowConfig] = useState(false);

    // Quarter/Year Filter State (same pattern as pipeline)
    const [selectedQuarters, setSelectedQuarters] = useState<string[]>([]);
    const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());

    // Filtered + computed metrics
    const filteredMetrics = useMemo(() => {
        const allDeals = initialDeals || [];
        const filtered = selectedQuarters.length ? allDeals.filter(deal => selectedQuarters.includes(reportingQuarter(deal) || '')) : allDeals;
        return calculateDashboardMetrics(filtered, selectedQuarters);
    }, [initialDeals, selectedQuarters]);

    // Handle Drag End
    const onDragEnd = (result: DropResult) => {
        if (!result.destination) return;
        const destination = result.destination;
        setWidgets(current => reorderVisibleDashboardWidgets(current, result.source.index, destination.index, result.draggableId));
    };

    const toggleWidget = (id: string) => {
        setWidgets(widgets.map(w => w.id === id ? { ...w, isVisible: !w.isVisible } : w));
    };

    const resetLayout = () => setWidgets(DEFAULT_LAYOUT);

    const renderWidget = (id: string) => {
        switch (id) {
            case 'ai_suggestions': return <ContactSuggestionsWidget showEmptyState />;
            case 'ai_actions': return <PermissionGate permission="activities:read"><AiActionsWidget /></PermissionGate>;
            case 'stats': return <StatsWidget metrics={filteredMetrics} />;
            case 'chart': return <SalesChartWidget data={filteredMetrics.monthlyRevenue || []} />;
            case 'recent_deals': return <RecentDealsWidget deals={recentDeals} />;
            case 'tasks': return <PermissionGate permission="activities:read"><TasksWidget /></PermissionGate>;
            case 'performers': return <TopPerformersWidget data={filteredMetrics.dealsByOwner || []} />;
            case 'funnel': return <FunnelWidget data={filteredMetrics.dealsByStage || []} />;
            case 'health': return <HealthWidget metrics={filteredMetrics} />;
            default: return null;
        }
    };

    const getWidgetLabel = (id: string) => {
        const labels: Record<string, string> = {
            ai_suggestions: 'Sugestões de Contatos',
            ai_actions: 'Lembretes comerciais',
            stats: 'Estatísticas Principais',
            chart: 'Gráfico de Desempenho',
            recent_deals: 'Oportunidades recentes',
            tasks: 'Minhas Tarefas',
            performers: 'Desempenho por responsável',
            funnel: 'Funil de Vendas',
            health: 'Saúde do Pipeline'
        };
        return labels[id] || id;
    };

    return (
        <WorkspaceFrame data-slot="sales-dashboard" data-dashboard-mode={showConfig ? "customize" : "view"}>
            {/* Header Section */}
            <PageHeader
                title="Visão Geral"
                description={selectedQuarters.length ? "Indicadores: " + selectedQuarters.join(" · ") : "Indicadores de todos os períodos · gráfico: últimos 6 meses."}
            >
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                    {/* Year + Quarter Pill Selector — same as Pipeline */}
                    <div className="flex max-w-full flex-wrap items-center gap-2 rounded-[var(--radius-control)] border border-border bg-card p-1">
                        {/* Year Selector */}
                        <div className="flex items-center gap-1 px-3 border-r border-border shrink-0 h-full">
                            <CalendarDays className="h-3.5 w-3.5 text-primary opacity-50" />
                            <select
                                aria-label="Selecionar ano do Dashboard"
                                value={selectedYear}
                                onChange={(e) => setSelectedYear(Number(e.target.value))}
                                className="min-h-8 cursor-pointer bg-transparent py-1 pl-1 pr-4 text-foreground outline-none ds-type-control ds-select-external-indicator"
                            >
                                {[selectedYear - 1, selectedYear, selectedYear + 1].map(year => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                            <svg className="h-3 w-3 text-muted-foreground -ml-4 pointer-events-none" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M19 9l-7 7-7-7"></path></svg>
                        </div>

                        {/* Tempo Todo + Q1–Q4 */}
                        <div className="flex flex-wrap gap-1 items-center px-1">
                            <button
                                type="button"
                                aria-pressed={selectedQuarters.length === 0}
                                onClick={() => setSelectedQuarters([])}
                                className={`focus-ring min-h-[var(--ds-control-height-small)] whitespace-nowrap rounded-[var(--radius-control)] px-3 ds-type-control transition-colors ${selectedQuarters.length === 0 ? 'bg-primary text-primary-foreground shadow-control-ui' : 'text-muted-foreground hover:bg-muted hover:text-foreground'}`}
                            >
                                Todos os períodos
                            </button>
                            {[
                                { id: 'Q1', label: 'Q1' },
                                { id: 'Q2', label: 'Q2' },
                                { id: 'Q3', label: 'Q3' },
                                { id: 'Q4', label: 'Q4' },
                            ].map((tab) => {
                                const val = `${selectedYear}-${tab.id}`;
                                const isSelected = selectedQuarters.includes(val);
                                const hasSelectionsInOtherYears = !isSelected && selectedQuarters.some(sq => sq.endsWith(`-${tab.id}`) && !sq.startsWith(`${selectedYear}-`));

                                return (
                                    <button
                                        key={tab.id}
                                        type="button"
                                        aria-pressed={isSelected}
                                        aria-label={`Filtrar por ${tab.label}`}
                                        onClick={() => {
                                            setSelectedQuarters(prev =>
                                                prev.includes(val)
                                                    ? prev.filter(q => q !== val)
                                                    : [...prev, val].sort()
                                            );
                                        }}
                                        className={`focus-ring relative min-h-[var(--ds-control-height-small)] whitespace-nowrap rounded-[var(--radius-control)] px-3 ds-type-control transition-colors ${isSelected
                                            ? 'bg-primary text-primary-foreground shadow-control-ui'
                                            : hasSelectionsInOtherYears
                                                ? 'bg-secondary text-secondary-foreground hover:bg-accent'
                                                : 'text-muted-foreground hover:text-foreground hover:bg-muted'
                                            }`}
                                    >
                                        {tab.label}
                                        {hasSelectionsInOtherYears && (
                                            <span className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-primary"></span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <Button type="button" variant="outline" size="sm"
                        data-slot="dashboard-layout-toggle"
                        aria-label={showConfig ? "Concluir personalização do dashboard" : "Personalizar dashboard"}
                        aria-expanded={showConfig}
                        aria-controls={showConfig ? "dashboard-layout-options" : undefined}
                        onClick={() => setShowConfig(value => !value)}>
                        <Settings aria-hidden="true" />
                        {showConfig ? 'Concluir personalização' : 'Personalizar'}
                    </Button>
                </div>
            </PageHeader>

            {showConfig && (
                <WorkspacePanel id="dashboard-layout-options" role="region" aria-label="Personalizar dashboard">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                            <h2 className="ds-type-section-title">Personalizar dashboard</h2>
                            <p className="ds-type-body text-muted-foreground">Escolha os painéis e use os controles de mover para ajustar a ordem. Conclua para voltar à visualização.</p>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={() => setShowConfig(false)} aria-label="Concluir personalização">
                            <X aria-hidden="true" /> Concluir
                        </Button>
                    </div>
                    <div className="grid gap-2 mt-3 sm:grid-cols-2 xl:grid-cols-3">
                        {widgets.map(widget => (
                            <label key={widget.id} className="flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] border border-border px-3 py-2 cursor-pointer hover:bg-surface-subtle">
                                <input type="checkbox" className="size-4 shrink-0 accent-primary focus-ring"
                                    checked={widget.isVisible} onChange={() => toggleWidget(widget.id)} />
                                <span className="ds-type-control text-foreground">{getWidgetLabel(widget.id)}</span>
                            </label>
                        ))}
                    </div>
                    <div className="flex flex-wrap justify-between items-center gap-2 mt-3">
                        <p className="ds-type-metadata text-muted-foreground">{widgets.filter(widget=>widget.isVisible).length} de {widgets.length} painéis visíveis. Configuração desta sessão.</p>
                        <Button type="button" variant="outline" size="sm" onClick={resetLayout}>
                            <RotateCcw aria-hidden="true" /> Restaurar Padrão
                        </Button>
                    </div>
                </WorkspacePanel>
            )}

            {/* Draggable Dashboard Grid */}
            <DragDropContext onDragEnd={onDragEnd}>
                <Droppable droppableId="dashboard-grid">
                    {(provided) => (
                        <WorkspaceGrid
                            {...provided.droppableProps}
                            ref={provided.innerRef}
                            className="ds-dashboard-grid"
                        >
                            {widgets.filter(widget => widget.isVisible).map((widget, index) => (
                                    <Draggable key={widget.id} draggableId={widget.id} index={index} isDragDisabled={!showConfig}>
                                        {(provided, snapshot) => (
                                            <div
                                                ref={provided.innerRef}
                                                {...provided.draggableProps}
                                                data-qa-region={widget.id === 'stats' ? 'dashboard-stats-widget' : widget.id}
                                                data-workspace-span={widget.span}
                                                className={`relative min-w-0 ${snapshot.isDragging ? 'z-50 shadow-overlay-ui' : ''}`}
                                            >
                                                {showConfig && <>
                                                    <span
                                                        id={`dashboard-drag-instructions-${widget.id}`}
                                                        className="sr-only"
                                                    >
                                                        Pressione espaço para selecionar este widget, use as setas para mover, espaço para soltar ou Escape para cancelar.
                                                    </span>
                                                    <div
                                                        {...provided.dragHandleProps}
                                                        aria-label={`Mover widget ${getWidgetLabel(widget.id)}`}
                                                        aria-describedby={`dashboard-drag-instructions-${widget.id}`}
                                                        className="focus-ring mb-2 flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface-raised px-3 py-2 text-muted-foreground cursor-grab active:cursor-grabbing ds-type-control"
                                                        title="Arrastar Widget"
                                                    >
                                                        <GripHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                                                        <span className="min-w-0">Mover widget {getWidgetLabel(widget.id)}</span>
                                                    </div>
                                                </>}
                                                <div data-slot="dashboard-widget-content" className="min-w-0">
                                                    {renderWidget(widget.id)}
                                                </div>
                                            </div>
                                        )}
                                    </Draggable>
                            ))}
                            {provided.placeholder}
                        </WorkspaceGrid>
                    )}
                </Droppable>
            </DragDropContext>
        </WorkspaceFrame>
    );
};
