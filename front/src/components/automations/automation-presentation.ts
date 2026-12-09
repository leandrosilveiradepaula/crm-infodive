import type { Automation, TriggerType, ActionType } from '@/types/automation';

const triggerLabels: Record<TriggerType, string> = {
    deal_moved: 'Oportunidade movida',
    deal_created: 'Oportunidade criada',
};

const actionLabels: Record<ActionType, string> = {
    create_task: 'Criar tarefa',
};

export function automationTriggerLabel(type: string) {
    return triggerLabels[type as TriggerType] ?? type.replaceAll('_', ' ');
}

export function automationActionLabel(type: string) {
    return actionLabels[type as ActionType] ?? type.replaceAll('_', ' ');
}

export function automationSummary(flows: Pick<Automation, 'enabled' | 'executionCount' | 'successCount' | 'skippedCount'>[]) {
    const active = flows.filter(flow => flow.enabled).length;
    const executions = flows.reduce((sum, flow) => sum + (flow.executionCount || 0), 0);
    const successes = flows.reduce((sum, flow) => sum + (flow.successCount || 0), 0);
    const attempted=executions-flows.reduce((sum,flow)=>sum+(flow.skippedCount||0),0);
    return { active, inactive: flows.length - active, executions, successRate: attempted > 0 ? successes / attempted * 100 : null };
}

/** A resolved server action is not evidence of a successful write. */
export function requireConfirmedAutomationMutation(result: { success: boolean; error?: string } | null | undefined): void {
    if (result?.success !== true) throw new Error(result?.error || 'Operação não confirmada pelo servidor.');
}
