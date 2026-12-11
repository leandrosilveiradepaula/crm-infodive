import type { OpportunityStage } from "../contracts/opportunity";
import type { ReminderRule } from "../contracts/activity-reminder";
import { isOpenOpportunity, opportunityStagnation } from "./opportunity";

const dateFormat = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});

export function commercialDate(now: Date): string {
    return dateFormat.format(now);
}

export const REMINDER_DURATION_MS = 24 * 60 * 60 * 1000;

type ReminderOpportunity = {
    stage: OpportunityStage;
    stage_changed_at: Date;
    expected_close_date: string | null;
};

export function getReminderRule(deal: ReminderOpportunity, now: Date, stagnationDays?: number): ReminderRule | null {
    if (!isOpenOpportunity(deal.stage)) return null;
    if (deal.expected_close_date && deal.expected_close_date < commercialDate(now)) return "past_close_date";
    return opportunityStagnation(deal.stage, deal.stage_changed_at, now, stagnationDays).is_stagnant ? "stagnant_stage" : null;
}

export const reminderContent = {
    past_close_date: {
        title: "Revisar previsão de fechamento",
        description: "Confirme a situação comercial e atualize a previsão de fechamento.",
        reasoning: "A data prevista registrada é anterior à data de hoje.",
        priority: "high",
    },
    stagnant_stage: {
        title: "Revisar oportunidade parada",
        description: "Revise os impedimentos da etapa atual e combine o próximo passo comercial.",
        reasoning: "A oportunidade está na etapa atual há mais tempo que o prazo configurado.",
        priority: "medium",
    },
} as const;
