'use client';

import { Plus } from 'lucide-react';
import { automationActionLabel, automationTriggerLabel } from './automation-presentation';
import type { AutomationRecipe } from './automation-recipes';

interface AutomationRecipeCardProps {
    recipe: AutomationRecipe;
    disabled: boolean;
    onSelect: (recipe: AutomationRecipe) => void;
}

export function AutomationRecipeCard({
    recipe,
    disabled,
    onSelect,
}: AutomationRecipeCardProps) {
    const Icon = recipe.icon;
    return (
        <button
            type="button"
            aria-label={`Usar modelo ${recipe.title}`}
            disabled={disabled}
            onClick={() => onSelect(recipe)}
            className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-left shadow-control-ui transition-colors hover:border-primary/40 focus-ring"
        >
            <div className="flex items-start gap-3">
                <span className={`grid size-10 shrink-0 place-items-center rounded-[var(--radius-control)] ${recipe.bg}`}>
                    <Icon className={`size-5 ${recipe.color}`} aria-hidden="true" />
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
    );
}
