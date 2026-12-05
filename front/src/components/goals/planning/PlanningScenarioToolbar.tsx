'use client';

import { FolderOpen, Save } from 'lucide-react';
import { FilterBar } from '@/components/layout/FilterBar';

interface PlanningScenarioToolbarProps {
    scenariosCount: number;
    onOpenScenarios: () => void;
}

export function PlanningScenarioToolbar({
    scenariosCount,
    onOpenScenarios,
}: PlanningScenarioToolbarProps) {
    return (
        <FilterBar>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center w-full gap-4">
                <div>
                    <h2 className="text-body-ui font-semibold text-foreground ds-case-default tracking-normal">
                        Planejamento de Cenários Financeiros
                    </h2>
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal leading-normal mt-1">
                        Simule equipe, custos e rentabilidade do negócio
                    </p>
                </div>
                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={onOpenScenarios}
                        className="bg-muted/40 hover:bg-muted/60 text-foreground px-5 h-11 rounded-[var(--radius-panel)] text-metadata-ui font-semibold ds-case-default tracking-normal transition-all border border-border flex items-center gap-2 shadow-control-ui"
                    >
                        <FolderOpen className="h-3.5 w-3.5 text-primary" /> Meus Cenários ({scenariosCount})
                    </button>
                    <button
                        type="button"
                        onClick={onOpenScenarios}
                        className="bg-primary hover:bg-primary/90 text-primary-foreground px-5 h-11 rounded-[var(--radius-panel)] text-metadata-ui font-semibold ds-case-default tracking-normal transition-all shadow-overlay-ui shadow-primary/20 flex items-center gap-2"
                    >
                        <Save className="h-3.5 w-3.5" /> Salvar Cenário
                    </button>
                </div>
            </div>
        </FilterBar>
    );
}
