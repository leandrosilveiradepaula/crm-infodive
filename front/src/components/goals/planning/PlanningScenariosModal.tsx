'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { FolderOpen, Save, Target, Trash2, TrendingUp, X } from 'lucide-react';
import type { PlanningScenario } from '@crm/back/contracts/planning';

interface PlanningScenariosModalProps {
    scenarios: PlanningScenario[];
    scenarioName: string;
    scenarioNameLabel: string;
    compareScenarioId: string | null;
    onScenarioNameChange: (value: string) => void;
    onSave: () => void;
    onClose: () => void;
    onLoadScenario: (scenarioId: string) => void;
    onDeleteScenario: (scenarioId: string) => Promise<void>;
    onToggleCompare: (scenarioId: string) => void;
    onApplyToGoals: (scenario: PlanningScenario) => void;
}

export function PlanningScenariosModal({
    scenarios,
    scenarioName,
    scenarioNameLabel,
    compareScenarioId,
    onScenarioNameChange,
    onSave,
    onClose,
    onLoadScenario,
    onDeleteScenario,
    onToggleCompare,
    onApplyToGoals,
}: PlanningScenariosModalProps) {
    return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 animate-in fade-in duration-200">
            <div data-row-menu-scope="" className="bg-card border border-border rounded-[var(--radius-panel)] shadow-overlay-ui w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col animate-in zoom-in-95 duration-200">
                <div className="px-6 py-4 border-b border-border flex justify-between items-center bg-muted/30">
                    <div>
                        <h3 className="text-section-title font-semibold text-foreground flex items-center gap-2">
                            <FolderOpen className="h-5 w-5 text-primary" /> Gerenciador de Cenários
                        </h3>
                        <p className="text-metadata-ui text-muted-foreground mt-1">Grave uma premissa ou carregue históricos anteriores.</p>
                    </div>
                    <button type="button" aria-label="Fechar gerenciador de cenários" onClick={onClose} className="text-muted-foreground hover:text-foreground p-2 rounded-full hover:bg-muted transition-colors">
                        <X className="h-5 w-5" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto flex-1 bg-background/50">
                    <div className="bg-card border border-border rounded-[var(--radius-panel)] p-5 mb-8 flex flex-col md:flex-row justify-between items-start md:items-center shadow-control-ui gap-4">
                        <div>
                            <h4 className="font-bold text-body-ui text-foreground">Salvar as configurações da tela</h4>
                            <p className="text-metadata-ui text-muted-foreground mt-0.5">Irá guardar Sazonalidade, Equipe, Múltiplos e Custos ativos.</p>
                        </div>
                        <div className="flex w-full md:w-auto gap-2">
                            <input
                                type="text"
                                aria-label={scenarioNameLabel}
                                placeholder="Nome Ex: 'Cenário Otimista'"
                                className="bg-background border border-border rounded-[var(--radius-panel)] px-4 py-2 text-foreground focus:ring-1 focus:ring-primary outline-none flex-1 md:w-64 ds-type-control"
                                value={scenarioName}
                                onChange={(e) => onScenarioNameChange(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && scenarioName.trim()) {
                                        onSave();
                                        onClose();
                                    }
                                }}
                            />
                            <button
                                type="button"
                                onClick={() => {
                                    onSave();
                                    onClose();
                                }}
                                disabled={!scenarioName.trim()}
                                className="bg-primary hover:bg-primary text-primary-foreground px-5 py-2 rounded-[var(--radius-panel)] text-body-ui font-bold transition-colors disabled:opacity-50 flex items-center gap-2"
                            >
                                <Save className="h-4 w-4" /> Salvar
                            </button>
                        </div>
                    </div>

                    <h4 className="font-semibold text-metadata-ui text-muted-foreground ds-case-default tracking-normal mb-4">
                        Seus Cenários Arquivados
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {scenarios.map((scenario) => (
                            <div key={scenario.id} className="bg-card hover:border-primary/50 border border-border rounded-[var(--radius-panel)] p-5 transition-all group relative shadow-control-ui">
                                <div className="absolute top-3 right-3">
                                    <RowActionsMenu
                                        label={`Ações do cenário ${scenario.name}`}
                                        actions={[
                                            {
                                                label: 'Carregar cenário',
                                                icon: FolderOpen,
                                                onAction: () => {
                                                    onLoadScenario(scenario.id);
                                                    onClose();
                                                },
                                            },
                                            {
                                                label: compareScenarioId === scenario.id ? 'Parar comparação visual' : 'Comparar no gráfico',
                                                icon: compareScenarioId === scenario.id ? X : TrendingUp,
                                                onAction: () => {
                                                    onToggleCompare(scenario.id);
                                                    onClose();
                                                },
                                            },
                                            {
                                                label: 'Excluir cenário',
                                                icon: Trash2,
                                                destructive: true,
                                                onAction: () => void onDeleteScenario(scenario.id),
                                            },
                                        ]}
                                    />
                                </div>

                                <div
                                    onClick={() => {
                                        onLoadScenario(scenario.id);
                                        onClose();
                                    }}
                                    className="cursor-pointer"
                                >
                                    <h4 className="font-bold text-foreground text-body-ui mb-3 pr-16 truncate">{scenario.name}</h4>
                                    <div className="grid grid-cols-2 gap-2 text-metadata-ui text-muted-foreground bg-muted/30 p-2.5 rounded-[var(--radius-panel)] mb-4">
                                        <div>
                                            <span className="block text-metadata-ui ds-case-default font-bold text-muted-foreground/70">Equipe</span>
                                            <span className="font-medium text-foreground">{scenario.total_headcount} staffs</span>
                                        </div>
                                        <div>
                                            <span className="block text-metadata-ui ds-case-default font-bold text-muted-foreground/70">Meta mensal</span>
                                            <span className="font-medium text-foreground">
                                                {(scenario.monthly_revenue_goal_cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex justify-between items-center mb-1">
                                        <span className="text-metadata-ui text-muted-foreground font-medium">
                                            Salvo em {new Date(scenario.created_at).toLocaleDateString('pt-BR')}
                                        </span>
                                    </div>

                                    {scenario.monthly_revenue_goal_cents > 0 ? (
                                        <button
                                            type="button"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                onClose();
                                                onApplyToGoals(scenario);
                                            }}
                                            className="w-full mt-4 flex items-center justify-center gap-2 bg-primary/10 text-primary hover:bg-primary/20 py-2 rounded-[var(--radius-panel)] text-metadata-ui font-bold transition-colors"
                                        >
                                            <Target className="h-3.5 w-3.5" /> Enviar Base p/ CRM
                                        </button>
                                    ) : (
                                        <div className="w-full mt-4 text-center text-metadata-ui text-muted-foreground italic bg-muted/30 py-2 rounded-[var(--radius-panel)] border border-dashed border-border px-2">
                                            Sem meta de faturamento para aplicar
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        {scenarios.length === 0 && (
                            <div className="col-span-1 md:col-span-2 lg:col-span-3 text-center py-12 bg-muted/30 rounded-[var(--radius-panel)] border border-dashed border-border flex flex-col items-center justify-center">
                                <FolderOpen className="h-10 w-10 text-muted-foreground/40 mb-3" />
                                <p className="text-muted-foreground text-body-ui font-bold">Base Vazia</p>
                                <p className="text-muted-foreground text-metadata-ui mt-1 max-w-sm">Use o campo acima para imortalizar suas primeiras configurações de planejamento financeiro.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
