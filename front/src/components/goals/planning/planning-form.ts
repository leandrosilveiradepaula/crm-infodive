import type { PlanningGoalMode, PlanningPremises } from '@crm/back/contracts/planning';

/** What the Planning screen edits, in reais. Every calculation happens on the server. */
export type GoalMode = PlanningGoalMode;
export interface PlanningStaffItem {
    id: string;
    role: string;
    salary: number;
    count: number;
    rampUp?: number;
}
export interface PlanningCostItem {
    id: string;
    name: string;
    value: number;
}
export type QuarterlyPercentages = PlanningPremises['quarterly_percentages'];

export interface PlanningForm {
    staff: PlanningStaffItem[];
    payrollTax: number;
    fixedCostItems: PlanningCostItem[];
    variableCostItems: PlanningCostItem[];
    goalMode: GoalMode;
    goalValue: number | string;
    avgTicket: number | string;
    conversionRate: number | string;
    qPct: QuarterlyPercentages;
}

export const DEFAULT_PLANNING_FORM: PlanningForm = {
    staff: [
        { id: '1', role: 'SDR / Pré-vendas', salary: 3500, count: 2, rampUp: 1 },
        { id: '2', role: 'Closer / Vendedor', salary: 6000, count: 3, rampUp: 3 },
        { id: '3', role: 'Gerente de Vendas', salary: 12000, count: 1, rampUp: 0 },
    ],
    payrollTax: 70,
    fixedCostItems: [
        { id: '1', name: 'Aluguel & Condomínio', value: 4500 },
        { id: '2', name: 'Software & Licenças', value: 3500 },
        { id: '3', name: 'Marketing (Fixo)', value: 5000 },
        { id: '4', name: 'Contabilidade & Jurídico', value: 1500 },
    ],
    variableCostItems: [
        { id: '1', name: 'Impostos (Simples/Presumido)', value: 12.5 },
        { id: '2', name: 'Comissão (Média)', value: 5 },
        { id: '3', name: 'Taxa Adm. Cartão/Boleto', value: 1.5 },
    ],
    goalMode: 'revenue',
    goalValue: 150000,
    avgTicket: 5000,
    conversionRate: 15,
    qPct: { q1: 25, q2: 25, q3: 25, q4: 25 },
};

const number = (value: number | string) => Number(value) || 0;
const cents = (reais: number | string) => Math.round(number(reais) * 100);

export function toPremises(form: PlanningForm): PlanningPremises {
    return {
        staff: form.staff.map((item) => ({
            role: item.role, salary_cents: cents(item.salary), count: Math.trunc(number(item.count)),
            ramp_up_months: number(item.rampUp ?? 0),
        })),
        payroll_tax_percent: number(form.payrollTax),
        fixed_costs: form.fixedCostItems.map((item) => ({ name: item.name, value_cents: cents(item.value) })),
        variable_costs: form.variableCostItems.map((item) => ({ name: item.name, percent: number(item.value) })),
        goal: form.goalMode === 'profit_percent'
            ? { mode: form.goalMode, percent: number(form.goalValue) }
            : { mode: form.goalMode, amount_cents: cents(form.goalValue) },
        average_ticket_cents: cents(form.avgTicket),
        conversion_rate_percent: number(form.conversionRate),
        quarterly_percentages: form.qPct,
    };
}

export function fromPremises(premises: PlanningPremises): PlanningForm {
    return {
        staff: premises.staff.map((item, index) => ({
            id: String(index), role: item.role, salary: item.salary_cents / 100, count: item.count, rampUp: item.ramp_up_months,
        })),
        payrollTax: premises.payroll_tax_percent,
        fixedCostItems: premises.fixed_costs.map((item, index) => ({ id: String(index), name: item.name, value: item.value_cents / 100 })),
        variableCostItems: premises.variable_costs.map((item, index) => ({ id: String(index), name: item.name, value: item.percent })),
        goalMode: premises.goal.mode,
        goalValue: premises.goal.mode === 'profit_percent' ? premises.goal.percent : premises.goal.amount_cents / 100,
        avgTicket: premises.average_ticket_cents / 100,
        conversionRate: premises.conversion_rate_percent,
        qPct: premises.quarterly_percentages,
    };
}
