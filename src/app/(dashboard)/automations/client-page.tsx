'use client';

import { useState, useEffect } from 'react';
import {
    Zap,
    Plus,
    Activity,
    Clock,
    Settings,
    MoreHorizontal,
    Mail,
    Bell,
    RefreshCw,
    UserPlus,
    CheckCircle2,
    History,
    ArrowUpRight,
    Search,
    Trash2,
    Copy,
    Edit,
    AlertCircle,
    X
} from 'lucide-react';
import { NewAutomationModal } from '@/components/automations/NewAutomationModal';
import { AutomationHistorySheet } from '@/components/automations/HistorySheet';
import { toggleAutomation, createAutomation, deleteAutomation, updateAutomation } from '@/app/(dashboard)/automations/actions';
import { type Automation } from '@/types/automation';
import { useRouter } from 'next/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { ThemeInput } from '@/components/ui/theme/ThemeComponents';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
    DropdownMenuSeparator
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import { Button } from '@/components/ui/button';
import { automationSummary, automationTriggerLabel, automationActionLabel, requireConfirmedAutomationMutation } from '@/components/automations/automation-presentation';

interface AutomationsClientPageProps {
    initialAutomations: Automation[];
    canManage?: boolean;
    initialError?: string;
}

export default function AutomationsClientPage({ initialAutomations, canManage = false, initialError }: AutomationsClientPageProps) {
    const router = useRouter();
    const [automations, setAutomations] = useState(initialAutomations);
    const [pendingId, setPendingId] = useState<string | null>(null);
    useEffect(() => setAutomations(initialAutomations), [initialAutomations]);
    const [searchTerm, setSearchTerm] = useState('');
    const [builderPrompt, setBuilderPrompt] = useState('');
    const [showNewModal, setShowNewModal] = useState(false);
    const [initialModalData, setInitialModalData] = useState<Partial<Automation> | undefined>(undefined);
    const [selectedAutomation, setSelectedAutomation] = useState<Automation | null>(null);
    const [showHistory, setShowHistory] = useState(false);
    const [filterType, setFilterType] = useState<string | null>(null);


    // All six models use the supported runtime, without hidden filters.
    const recipes = [
        { title: 'Primeiro contato', triggerType: 'deal_created', actionType: 'create_task', category: 'welcome', icon: UserPlus, color: 'text-primary', bg: 'bg-primary/10' },
        { title: 'Qualificar oportunidade', triggerType: 'deal_created', actionType: 'create_task', category: 'followup', icon: CheckCircle2, color: 'text-success-readable', bg: 'bg-success-subtle' },
        { title: 'Revisar dados comerciais', triggerType: 'deal_created', actionType: 'create_task', category: 'custom', icon: Settings, color: 'text-foreground', bg: 'bg-surface-subtle' },
        { title: 'Revisar mudança de etapa', triggerType: 'deal_moved', actionType: 'create_task', category: 'alert', icon: ArrowUpRight, color: 'text-muted-foreground', bg: 'bg-info-subtle' },
        { title: 'Definir próximo passo', triggerType: 'deal_moved', actionType: 'create_task', category: 'followup', icon: Clock, color: 'text-primary', bg: 'bg-primary/10' },
        { title: 'Acompanhar transição', triggerType: 'deal_moved', actionType: 'create_task', category: 'followup', icon: RefreshCw, color: 'text-primary', bg: 'bg-primary/10' },
    ];

    const parseDraftIntent = (prompt: string): Partial<Automation> => ({
        // This is text prefill, not an AI interpreter. The user chooses the actual trigger.
        name: prompt.slice(0,250),
        trigger: {type:'deal_created',config:{}},
        actions: [{type:'create_task',config:{title:prompt.slice(0,500)}}],
        conditions: [],
        category: 'custom',
        enabled: false,
    });

    const prepareDraft = (prompt = builderPrompt) => {
        if (!prompt.trim()) {
            setInitialModalData(undefined);
        } else {
            const data = parseDraftIntent(prompt.trim());
            setInitialModalData(data);
        }
        setShowNewModal(true);
    };

    const handleUseRecipe = (recipe: typeof recipes[0]) => {
        const data: Partial<Automation> = {
            name: recipe.title,
            category: recipe.category as any,
            trigger: { type: recipe.triggerType as any, config: {} },
            actions: [{ type: recipe.actionType as any, config: { title: recipe.title } }]
        };
        setInitialModalData(data);
        setShowNewModal(true);
    };

    const summary = automationSummary(automations);
    const stats: StatItem[] = [
        {
            label: "Fluxos ativos",
            value: summary.active,
            description: `${summary.inactive} pausado(s)`,
            icon: Activity,
            tone: "primary",
            onClick: () => setFilterType(filterType === 'active' ? null : 'active'),
        },
        {
            label: "Execuções",
            value: summary.executions,
            description: "Execuções registradas",
            icon: Zap,
            tone: "info",
        },
        {
            label: "Taxa de sucesso",
            value: summary.successRate === null ? '—' : `${summary.successRate.toFixed(1)}%`,
            description: summary.successRate === null ? "Sem execuções registradas" : "Execuções sem erro",
            icon: CheckCircle2,
            tone: "neutral",
        },
    ];

    // Filtered automations
    const filteredAutomations = automations.filter((a: Automation) => {
        const matchesSearch = a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            a.description?.toLowerCase().includes(searchTerm.toLowerCase());

        if (filterType === 'failed') return matchesSearch && (a.failureCount || 0) > 0;
        if (filterType === 'active') return matchesSearch && a.enabled;
        if (filterType === 'inactive') return matchesSearch && !a.enabled;

        return matchesSearch;
    });

    function confirmedRule(result: {success:boolean;data?:Automation;error?:string}) {
        requireConfirmedAutomationMutation(result);
        if (!result.data) throw new Error('Registro do fluxo não confirmado.');
        const data=result.data;
        setAutomations(prev=>[data,...prev.filter(row=>row.id!==data.id)]);
    }
    const handleSave = async (automation: Partial<Automation>) => {
        if(!canManage) throw new Error('Operação não autorizada.');
        const result = automation.id
            ? await updateAutomation(automation.id, automation)
            : await createAutomation(automation);
        confirmedRule(result);
        toast.success('Fluxo salvo e pausado. Ative após revisar.');
        setShowNewModal(false);
        setInitialModalData(undefined);
        router.refresh();
    };

    const handleToggle = async (automation: Automation, enabled: boolean) => {
        if(!canManage||pendingId||!automation.revision) return;
        setPendingId(automation.id);
        try {
            const result=await toggleAutomation(automation.id, enabled, automation.revision);
            confirmedRule(result);
            toast.success(enabled ? 'Fluxo habilitado para novos eventos' : 'Fluxo pausado');
            router.refresh();
        } catch(error) {
            toast.error(error instanceof Error?error.message:'Não foi possível alterar o status do fluxo.');
        } finally {setPendingId(null);}
    };

    const handleDelete = async (automation: Automation) => {
        if(!canManage||pendingId||!automation.revision||!confirm('Tem certeza que deseja excluir este fluxo sem histórico?')) return;
        setPendingId(automation.id);
        try {
            const result=await deleteAutomation(automation.id,automation.revision);
            requireConfirmedAutomationMutation(result);
            setAutomations(prev=>prev.filter(row=>row.id!==automation.id));
            toast.success('Automação excluída');
            router.refresh();
        } catch(error) {
            toast.error(error instanceof Error?error.message:'Não foi possível excluir a automação.');
        } finally {setPendingId(null);}
    };

    const handleDuplicate = async (automation: Automation) => {
        if(!canManage||pendingId||automation.runtimeState!=='ready') return;
        setPendingId(automation.id);
        const copy:Partial<Automation> = {
            name: (automation.name+' (Cópia)').slice(0,250),
            description: automation.description,category:automation.category,
            trigger:automation.trigger,conditions:automation.conditions,actions:automation.actions,
            enabled:false
        };
        try {
            const result=await createAutomation(copy);
            confirmedRule(result);
            toast.success('Automação duplicada e pausada');
            router.refresh();
        } catch(error) {
            toast.error(error instanceof Error?error.message:'Não foi possível duplicar a automação.');
        } finally {setPendingId(null);}
    };

    const getCategoryIcon = (category?: string) => {
        switch (category) {
            case 'followup': return <RefreshCw className="h-5 w-5 text-primary" />;
            case 'alert': return <Bell className="h-5 w-5 text-warning-readable" />;
            case 'welcome': return <UserPlus className="h-5 w-5 text-success-readable" />;
            default: return <Settings className="h-5 w-5 text-muted-foreground" />;
        }
    };

    if(initialError) return <div className="space-y-4"><PageHeader title="Automações" description="Consulta indisponível."/>
        <p role="alert" className="text-body-ui text-destructive-readable">{initialError}</p>
        <Button variant="outline" onClick={()=>router.refresh()}>Tentar novamente</Button></div>;
    return (
        <div className="ds-workspace-stack">
            {/* Top Bar / Header */}
            <PageHeader
                title="Automações"
                description="Configure tarefas internas disparadas por eventos do Pipeline e consulte execuções reais."
            >
                <div className="flex flex-wrap items-center gap-2">
                    <Button asChild variant="outline">
                        <a href="#automation-modelos">Ver modelos</a>
                    </Button>
                    <Button
                        disabled={!canManage}
                        onClick={() => {
                            setInitialModalData(undefined);
                            setShowNewModal(true);
                        }}
                        size="lg"
                    >
                        <Plus /> Criar Fluxo
                    </Button>
                </div>
            </PageHeader>

            <section aria-label="Preparar fluxo" className="rounded-[var(--radius-panel)] border border-border bg-card p-4 shadow-control-ui">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                        <span className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground">
                            <Zap className="size-5" aria-hidden="true" />
                        </span>
                        <div>
                            <h2 className="text-section-title font-semibold text-foreground">Prepare um novo fluxo</h2>
                            <p className="mt-1 text-body-ui text-muted-foreground">Informe um título de tarefa, escolha o gatilho e revise a configuração antes de ativar.</p>
                        </div>
                    </div>
                    <div className="flex min-w-0 flex-col gap-2 sm:flex-row lg:w-[min(100%,32rem)]">
                        <ThemeInput
                            placeholder="Ex.: revisar dados da nova oportunidade"
                            disabled={!canManage}
                            aria-label="Descrever automação"
                            className="min-w-0 flex-1"
                            value={builderPrompt}
                            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setBuilderPrompt(e.target.value)}
                        />
                        <Button type="button" disabled={!canManage} onClick={() => prepareDraft()} className="w-full sm:w-auto">
                            Preparar fluxo
                        </Button>
                    </div>
                </div>
            </section>

            <div role="note" className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-subtle p-3">
                <AlertCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <p className="text-body-ui text-foreground">Fluxos criam tarefas internas por evento do Pipeline ou revisão diária de oportunidades abertas, com condições, prioridade e vencimento. A revisão diária depende de executor externo; ativar um fluxo não comprova que ele esteja em operação. Fluxos novos e editados ficam pausados. Sem envio externo ou alteração automática de oportunidades.</p>
            </div>

            {!canManage && <p className="text-body-ui text-muted-foreground">Seu perfil pode consultar os fluxos e o histórico. A configuração é restrita à gestão.</p>}
            {/* Premium Stats Grid */}
            <StatsGrid items={stats} />

            {/* Automation Grid Section */}
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-section-title font-semibold flex flex-wrap items-center gap-3 text-foreground">
                        Fluxos de trabalho
                        {filterType && (
                            <span className="text-metadata-ui font-semibold bg-primary/20 text-primary px-3 py-1 rounded-full flex items-center gap-2">
                                <AlertCircle className="h-3 w-3" /> Filtrado: {filterType === 'active' ? 'Ativos' : filterType === 'inactive' ? 'Pausados' : 'Com falhas'}
                                <button type="button" aria-label="Limpar filtro de tipo" onClick={() => setFilterType(null)} className="focus-ring rounded-full px-1 hover:text-foreground">×</button>
                            </span>
                        )}
                        <span className="bg-surface-raised text-metadata-ui px-3 py-1 rounded-full text-foreground">
                            {filteredAutomations.length}
                        </span>
                    </h2>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                    <div className="relative w-full sm:max-w-[24rem]">
                        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <ThemeInput
                            aria-label="Buscar fluxos de trabalho"
                            placeholder="Buscar fluxos"
                            className="pl-9"
                            value={searchTerm}
                            onChange={(event: React.ChangeEvent<HTMLInputElement>) => setSearchTerm(event.target.value)}
                        />
                    </div>
                    <div role="group" aria-label="Filtrar fluxos por status" className="flex flex-wrap gap-2">
                        {([{ id: null, label: 'Todos' }, { id: 'active', label: 'Ativos' }, { id: 'inactive', label: 'Pausados' }, { id: 'failed', label: 'Com falhas' }] as const).map(filter => (
                            <Button
                                key={filter.label}
                                type="button"
                                variant={filterType === filter.id ? 'default' : 'outline'}
                                aria-pressed={filterType === filter.id}
                                onClick={() => setFilterType(filter.id)}
                                size="sm"
                            >
                                {filter.label}
                            </Button>
                        ))}
                    </div>
                </div>

                {filteredAutomations.length === 0 ? (
                    <div className="py-12">
                        <PremiumEmptyState
                            icon={Zap}
                            title="Nenhuma automação encontrada"
                            description={searchTerm || filterType
                                ? "Não encontramos fluxos com os filtros aplicados."
                                : "Escolha um modelo ou crie um fluxo para começar."}
                            actionLabel={searchTerm || filterType ? "Limpar filtros" : canManage ? "Criar automação" : undefined}
                            onAction={() => {
                                if (searchTerm || filterType) {
                                    setSearchTerm('');
                                    setFilterType(null);
                                } else {
                                    setInitialModalData(undefined);
                                    setShowNewModal(true);
                                }
                            }}
                        />
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                        {filteredAutomations.map(automation => (
                            <div
                                key={automation.id}
                                data-slot="automation-card"
                                className={`group relative min-w-0 bg-card p-4 rounded-[var(--radius-panel)] border shadow-card-ui transition-colors ${automation.enabled
                                    ? 'border-border hover:border-primary/30'
                                    : 'border-border border-dashed'
                                    }`}
                            >
                                <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
                                    <div className="flex min-w-0 items-start gap-3">
                                        <div className={`shrink-0 p-3 rounded-[var(--radius-panel)] transition-all duration-500 ${automation.enabled
                                            ? 'bg-primary/10 group-hover:bg-primary/20'
                                            : 'bg-muted'
                                            }`}>
                                            {getCategoryIcon(automation.category)}
                                        </div>
                                        <div>
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="break-words font-semibold text-section-title text-foreground group-hover:text-primary transition-colors">{automation.name}</h3>
                                                {(!automation.enabled || automation.runtimeState!=='ready') && (
                                                    <span className="text-metadata-ui font-medium text-foreground bg-muted px-2.5 py-1 rounded-[var(--radius-panel)]">{automation.runtimeState==='legacy'?'Legado preservado':automation.runtimeState==='invalid'?'Configuração incompatível':'Pausado'}</span>
                                                )}
                                            </div>
                                            <p className="text-body-ui text-foreground mt-1 line-clamp-1">{automation.description}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <label className="relative inline-flex min-w-12 min-h-7 items-center cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background">
                                            <input
                                                type="checkbox"
                                                aria-label="Habilitar automação"
                                                checked={automation.enabled}
                                                disabled={!canManage || !!pendingId || !automation.revision || automation.runtimeState==='legacy' || (automation.runtimeState==='invalid'&&!automation.enabled)}
                                                onChange={(e) => handleToggle(automation, e.target.checked)}
                                                className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
                                            />
                                            <div aria-hidden="true" className="pointer-events-none w-12 h-6.5 bg-muted peer-disabled:opacity-50 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:bg-card after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary border border-border"></div>
                                        </label>

                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button type="button" aria-label="Opções da automação" className="focus-ring rounded-[var(--radius-control)] p-2 text-muted-foreground hover:text-foreground transition-colors">
                                                    <MoreHorizontal className="h-5 w-5" />
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="end" className="w-48 bg-card border-border p-2 rounded-[var(--radius-panel)] shadow-overlay-ui">
                                                <DropdownMenuItem
                                                    disabled={!canManage || !!pendingId || automation.runtimeState!=='ready'}
                                                    onClick={() => {
                                                        setInitialModalData(automation);
                                                        setShowNewModal(true);
                                                    }}
                                                    className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-muted transition-all font-bold group"
                                                >
                                                    <Edit className="h-4 w-4 text-primary group-hover:scale-110 transition-transform" />
                                                    Editar Fluxo
                                                </DropdownMenuItem>
                                                <DropdownMenuItem
                                                    disabled={!canManage || !!pendingId || automation.runtimeState!=='ready'}
                                                    onClick={() => handleDuplicate(automation)}
                                                    className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-muted transition-all font-bold group"
                                                >
                                                    <Copy className="h-4 w-4 text-success-readable group-hover:scale-110 transition-transform" />
                                                    Duplicar
                                                </DropdownMenuItem>
                                                <DropdownMenuSeparator className="bg-border my-1" />
                                                <DropdownMenuItem
                                                    disabled={!canManage || !!pendingId || automation.runtimeState==='legacy' || automation.enabled || automation.executionCount>0}
                                                    onClick={() => handleDelete(automation)}
                                                    className="flex items-center gap-3 p-3 rounded-[var(--radius-panel)] cursor-pointer hover:bg-destructive-subtle text-destructive-readable transition-all font-bold group"
                                                >
                                                    <Trash2 className="h-4 w-4 group-hover:scale-110 transition-transform text-destructive-readable" />
                                                    Excluir
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 gap-3 mb-4 sm:grid-cols-2">
                                    <div className="bg-surface-subtle p-4 rounded-[var(--radius-panel)] border border-border group-hover:border-border transition-colors">
                                        <p className="text-metadata-ui font-medium text-foreground mb-2">Gatilho</p>
                                        <p className="text-body-ui font-bold text-foreground flex items-center gap-2">
                                            <span className="h-2 w-2 rounded-full bg-primary shrink-0" />
                                            {automation.trigger ? automationTriggerLabel(automation.trigger.type) : 'Não configurado'}
                                        </p>
                                        {automation.runtimeState==='ready'&&<p className="mt-1 text-metadata-ui text-muted-foreground">{automation.conditions?.length??0} condição(ões) · todas devem ser atendidas</p>}
                                        {automation.runtimeState==='ready'&&automation.trigger?.type==='time_based'&&<p className="mt-1 text-body-ui text-muted-foreground">Diariamente às {automation.trigger.config.dailyAt} (Brasília) · requer executor externo</p>}
                                    </div>
                                    <div className="bg-surface-subtle p-4 rounded-[var(--radius-panel)] border border-border group-hover:border-border transition-colors">
                                        <p className="text-metadata-ui font-medium text-foreground mb-2">Ações</p>
                                        <div className="flex gap-2 flex-wrap">
                                            {automation.actions?.map((action: any, idx: number) => (
                                                <span
                                                    key={`${action.type}-${idx}`}
                                                    className="text-metadata-ui font-medium bg-background border border-border px-3 py-1.5 rounded-[var(--radius-panel)] text-primary group-hover:border-primary/20 transition-all"
                                                >
                                                    {automationActionLabel(action.type)}{automation.runtimeState==='ready'&&action.type==='create_task'?' · '+(action.config?.dueDays??0)+'d':''}
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
                                    <div className="flex items-center gap-6">
                                        <div className="flex flex-col">
                                            <span className="text-metadata-ui font-bold text-foreground ds-case-default tracking-normal">Execuções</span>
                                            <span className="text-body-ui font-semibold text-foreground">{automation.executionCount || 0}</span>
                                        </div>
                                        <div className="flex flex-col">
                                            <span className="text-metadata-ui font-bold text-foreground ds-case-default tracking-normal">Taxa de sucesso</span>
                                            <span className={`text-body-ui font-semibold ${automation.executionCount>(automation.skippedCount??0) ? 'text-success-readable' : 'text-muted-foreground'}`}>
                                                {automation.executionCount>(automation.skippedCount??0)
                                                    ? `${((automation.successCount / (automation.executionCount-(automation.skippedCount??0))) * 100).toFixed(0)}%`
                                                    : '—'}
                                            </span>
                                        </div>
                                    </div>
                                    <button
                                        onClick={() => {
                                            setSelectedAutomation(automation);
                                            setShowHistory(true);
                                        }}
                                        className="flex items-center gap-2 text-foreground font-semibold text-metadata-ui underline underline-offset-4 hover:text-primary transition-colors group/btn"
                                    >
                                        <History className="h-4 w-4" />
                                        Ver execuções
                                        <ArrowUpRight className="h-3 w-3 opacity-0 -translate-y-1 group-hover/btn:opacity-100 group-hover/btn:translate-y-0 transition-all" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <section id="automation-modelos" tabIndex={-1} aria-label="Biblioteca de receitas" data-qa-region="automation-recipes" className="space-y-3">
                <div>
                    <h2 className="text-section-title font-semibold text-foreground">Biblioteca de modelos</h2>
                    <p className="mt-1 text-body-ui text-muted-foreground">Escolha um dos {recipes.length} modelos e revise o gatilho e as ações antes de salvar. Os modelos são pontos de partida, sem condições específicas configuradas.</p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                    {recipes.map(recipe => (
                        <button
                            key={recipe.title}
                            type="button"
                            aria-label={`Usar modelo ${recipe.title}`}
                            disabled={!canManage}
                            onClick={() => handleUseRecipe(recipe)}
                            className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-left shadow-control-ui transition-colors hover:border-primary/40 focus-ring"
                        >
                            <div className="flex items-start gap-3">
                                <span className={`grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] ${recipe.bg}`}>
                                    <recipe.icon className={`size-5 ${recipe.color}`} aria-hidden="true" />
                                </span>
                                <div className="min-w-0">
                                    <h3 className="break-words text-body-ui font-semibold text-foreground">{recipe.title}</h3>
                                    <p className="mt-1 text-metadata-ui text-muted-foreground">{automationTriggerLabel(recipe.triggerType)}</p>
                                </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="text-metadata-ui text-muted-foreground">{automationActionLabel(recipe.actionType)}</span>
                                <span className="inline-flex items-center gap-1 text-label-ui font-semibold text-foreground">
                                    Usar modelo <Plus className="size-4" aria-hidden="true" />
                                </span>
                            </div>
                        </button>
                    ))}
                </div>
            </section>

            {/* Modais e Sheets */}
            {showNewModal && (
                <NewAutomationModal
                    onClose={() => {
                        setShowNewModal(false);
                        setInitialModalData(undefined);
                    }}
                    onSave={handleSave}
                    initialData={initialModalData}
                />
            )}

            {selectedAutomation && showHistory && (
                <AutomationHistorySheet
                    automation={selectedAutomation}
                    open={showHistory}
                    onOpenChange={setShowHistory}
                />
            )}

        </div>
    );
}
