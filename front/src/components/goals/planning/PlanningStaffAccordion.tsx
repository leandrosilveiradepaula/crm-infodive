'use client';

import { ChevronDown, ChevronUp, Plus, Trash2, Users } from 'lucide-react';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import type { PlanningStaffItem } from '@/utils/planningCalculations';

interface PlanningStaffAccordionProps {
    isExpanded: boolean;
    onExpand: () => void;
    staff: PlanningStaffItem[];
    payrollTax: number;
    payrollTaxLabel: string;
    totalPayrollWithTaxes: number;
    onPayrollTaxChange: (value: number) => void;
    onAddStaff: () => void;
    onRemoveStaff: (id: string) => void;
    onUpdateStaff: <K extends keyof PlanningStaffItem>(
        id: string,
        field: K,
        value: PlanningStaffItem[K],
    ) => void;
}

export function PlanningStaffAccordion({
    isExpanded,
    onExpand,
    staff,
    payrollTax,
    payrollTaxLabel,
    totalPayrollWithTaxes,
    onPayrollTaxChange,
    onAddStaff,
    onRemoveStaff,
    onUpdateStaff,
}: PlanningStaffAccordionProps) {
    return (
        <div className="bg-card rounded-[var(--radius-panel)] border border-border shadow-control-ui overflow-hidden">
            <button
                type="button"
                aria-expanded={isExpanded}
                onClick={onExpand}
                className={`w-full flex justify-between items-center px-6 py-4 focus:outline-none transition-colors ${isExpanded ? 'bg-muted/10' : 'hover:bg-muted/30'}`}
            >
                <h3 className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal flex items-center gap-2.5">
                    <Users className="h-4 w-4 text-success-readable opacity-80" />
                    2. Equipe &amp; Folha de Pagamento
                </h3>
                {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground/50" /> : <ChevronDown className="h-4 w-4 text-muted-foreground/50" />}
            </button>

            {isExpanded && (
                <div className="p-6 pt-2 border-t border-border/50 animate-in slide-in-from-top-2 duration-300">
                    <div className="flex justify-between items-center mb-4">
                        <div className="flex items-center gap-1.5 bg-muted/50 rounded-[var(--radius-panel)] px-2 py-1">
                            <span className="text-metadata-ui text-muted-foreground font-bold">Encargos:</span>
                            <div className="relative w-12">
                                <input
                                    type="number"
                                    aria-label={payrollTaxLabel}
                                    className="w-full bg-transparent text-right text-accent-foreground outline-none p-0 focus:ring-0 border-none ds-type-control"
                                    value={payrollTax}
                                    onChange={(e) => onPayrollTaxChange(Number(e.target.value))}
                                />
                                <span className="absolute right-0 top-0 text-metadata-ui text-muted-foreground">%</span>
                            </div>
                        </div>
                        <button type="button" onClick={onAddStaff} className="text-metadata-ui font-bold text-primary hover:underline flex items-center gap-1">
                            <Plus className="h-3 w-3" /> Adicionar Cargo
                        </button>
                    </div>

                    <div className="space-y-4">
                        {staff.map((item) => (
                            <div key={item.id} className="grid grid-cols-12 gap-3 items-center group bg-muted/10 p-3 rounded-[var(--radius-panel)] border border-border/40 hover:border-border transition-all">
                                <div className="col-span-4 translate-y-[2px]">
                                    <input
                                        aria-label={`Cargo de ${item.role}`}
                                        className="w-full bg-transparent border-none text-foreground focus:ring-0 outline-none pb-1 ds-type-control"
                                        value={item.role}
                                        onChange={(e) => onUpdateStaff(item.id, 'role', e.target.value)}
                                        placeholder="Cargo"
                                    />
                                    <div className="h-[1px] w-full bg-border group-focus-within:bg-primary transition-colors"></div>
                                </div>
                                <div className="col-span-3">
                                    <ThemeCurrencyInput
                                        aria-label={`Salário mensal de ${item.role}`}
                                        className="w-full bg-muted/40 border border-border rounded-[var(--radius-panel)] px-3 h-9 text-right text-metadata-ui font-semibold text-foreground focus:ring-1 focus:ring-primary outline-none pl-7 transition-all"
                                        value={item.salary}
                                        onChange={(e) => onUpdateStaff(item.id, 'salary', Number(e.target.value))}
                                    />
                                </div>
                                <div className="col-span-2 flex items-center gap-2">
                                    <span className="text-metadata-ui font-semibold text-muted-foreground ds-case-default">x</span>
                                    <input
                                        type="number"
                                        aria-label={`Quantidade de profissionais no cargo ${item.role}`}
                                        className="w-full bg-muted/40 border border-border rounded-[var(--radius-panel)] h-9 text-center text-foreground focus:ring-1 focus:ring-primary outline-none transition-all ds-type-control"
                                        value={item.count}
                                        onChange={(e) => onUpdateStaff(item.id, 'count', Number(e.target.value))}
                                    />
                                </div>
                                <div className="col-span-2 relative">
                                    <input
                                        type="number"
                                        aria-label={`Meses de ramp-up de ${item.role}`}
                                        className="w-full bg-warning-subtle border border-warning/20 rounded-[var(--radius-panel)] h-9 text-center text-warning-readable focus:ring-1 focus:ring-warning outline-none transition-all pr-4 ds-type-control"
                                        value={item.rampUp || 0}
                                        onChange={(e) => onUpdateStaff(item.id, 'rampUp', Number(e.target.value))}
                                        title="Meses de Ramp-up"
                                    />
                                    <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-metadata-ui font-semibold text-warning-readable ds-case-default">M</span>
                                </div>
                                <div className="col-span-1 flex justify-end">
                                    <button
                                        type="button"
                                        aria-label={`Remover cargo ${item.role}`}
                                        onClick={() => onRemoveStaff(item.id)}
                                        className="p-2 text-muted-foreground hover:text-destructive-readable hover:bg-destructive-subtle rounded-[var(--radius-panel)] transition-all opacity-0 group-hover:opacity-100"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>

                    <div className="mt-4 pt-3 border-t border-border flex justify-between items-center text-metadata-ui">
                        <span className="text-muted-foreground font-medium">Total com Encargos ({payrollTax}%)</span>
                        <span className="font-bold text-foreground">
                            {totalPayrollWithTaxes.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </span>
                    </div>
                </div>
            )}
        </div>
    );
}
