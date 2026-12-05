import {
    Activity,
    ArrowUpRight,
    CheckCircle2,
    Clock,
    RefreshCw,
    Settings,
    UserPlus,
    Zap,
    type LucideIcon,
} from 'lucide-react';
import type { ActionType, Automation, TriggerType } from '@/types/automation';
import type { StatItem } from '@/components/layout/StatsGrid';

export type AutomationFilterType = 'active' | 'inactive' | 'failed' | null;

export interface AutomationRecipe {
    title: string;
    triggerType: TriggerType;
    actionType: ActionType;
    category: Automation['category'];
    icon: LucideIcon;
    color: string;
    bg: string;
}

export const AUTOMATION_STATUS_FILTERS: ReadonlyArray<{
    id: AutomationFilterType;
    label: string;
}> = [
    { id: null, label: 'Todos' },
    { id: 'active', label: 'Ativos' },
    { id: 'inactive', label: 'Pausados' },
    { id: 'failed', label: 'Com falhas' },
];

// All six models use the supported runtime, without hidden filters.
export const AUTOMATION_RECIPES: readonly AutomationRecipe[] = [
    { title: 'Primeiro contato', triggerType: 'deal_created', actionType: 'create_task', category: 'welcome', icon: UserPlus, color: 'text-primary', bg: 'bg-primary/10' },
    { title: 'Qualificar oportunidade', triggerType: 'deal_created', actionType: 'create_task', category: 'followup', icon: CheckCircle2, color: 'text-success-readable', bg: 'bg-success-subtle' },
    { title: 'Revisar dados comerciais', triggerType: 'deal_created', actionType: 'create_task', category: 'custom', icon: Settings, color: 'text-foreground', bg: 'bg-surface-subtle' },
    { title: 'Revisar mudança de etapa', triggerType: 'deal_moved', actionType: 'create_task', category: 'alert', icon: ArrowUpRight, color: 'text-muted-foreground', bg: 'bg-info-subtle' },
    { title: 'Definir próximo passo', triggerType: 'deal_moved', actionType: 'create_task', category: 'followup', icon: Clock, color: 'text-primary', bg: 'bg-primary/10' },
    { title: 'Acompanhar transição', triggerType: 'deal_moved', actionType: 'create_task', category: 'followup', icon: RefreshCw, color: 'text-primary', bg: 'bg-primary/10' },
];

export function parseDraftIntent(prompt: string): Partial<Automation> {
    return {
        // This is text prefill, not an AI interpreter. The user chooses the actual trigger.
        name: prompt.slice(0, 250),
        trigger: { type: 'deal_created', config: {} },
        actions: [{ type: 'create_task', config: { title: prompt.slice(0, 500) } }],
        conditions: [],
        category: 'custom',
        enabled: false,
    };
}

export function buildRecipeDraft(recipe: AutomationRecipe): Partial<Automation> {
    return {
        name: recipe.title,
        category: recipe.category,
        trigger: { type: recipe.triggerType, config: {} },
        actions: [{ type: recipe.actionType, config: { title: recipe.title } }],
    };
}

export function filterAutomationsList(
    automations: Automation[],
    searchTerm: string,
    filterType: AutomationFilterType,
): Automation[] {
    const normalizedSearch = searchTerm.toLowerCase();
    return automations.filter((automation) => {
        const matchesSearch =
            automation.name.toLowerCase().includes(normalizedSearch) ||
            automation.description?.toLowerCase().includes(normalizedSearch);

        if (filterType === 'failed') return matchesSearch && (automation.failureCount || 0) > 0;
        if (filterType === 'active') return matchesSearch && automation.enabled;
        if (filterType === 'inactive') return matchesSearch && !automation.enabled;
        return matchesSearch;
    });
}

export function buildAutomationStats(
    summary: { active: number; inactive: number; executions: number; successRate: number | null },
    onToggleActiveFilter: () => void,
): StatItem[] {
    return [
        {
            label: 'Fluxos ativos',
            value: summary.active,
            description: `${summary.inactive} pausado(s)`,
            icon: Activity,
            tone: 'primary',
            onClick: onToggleActiveFilter,
        },
        {
            label: 'Execuções',
            value: summary.executions,
            description: 'Execuções registradas',
            icon: Zap,
            tone: 'info',
        },
        {
            label: 'Taxa de sucesso',
            value: summary.successRate === null ? '—' : `${summary.successRate.toFixed(1)}%`,
            description: summary.successRate === null ? 'Sem execuções registradas' : 'Execuções sem erro',
            icon: CheckCircle2,
            tone: 'neutral',
        },
    ];
}
