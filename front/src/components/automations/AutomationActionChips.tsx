'use client';

import type { Action, Automation } from '@/types/automation';
import { automationActionLabel } from './automation-presentation';

interface AutomationActionChipsProps {
    actions?: Action[];
    runtimeState?: Automation['runtimeState'];
}

export function AutomationActionChips({ actions, runtimeState }: AutomationActionChipsProps) {
    return (
        <div className="flex gap-2 flex-wrap">
            {actions?.map((action, idx) => (
                <span
                    key={`${action.type}-${idx}`}
                    className="text-metadata-ui font-medium bg-background border border-border px-3 py-1.5 rounded-[var(--radius-panel)] text-primary group-hover:border-primary/20 transition-all"
                >
                    {automationActionLabel(action.type)}
                    {runtimeState === 'ready' && action.type === 'create_task'
                        ? ' · ' + (action.config?.dueDays ?? 0) + 'd'
                        : ''}
                </span>
            ))}
        </div>
    );
}
