import { calculateDealCommission } from '@/utils/commissionCalculator';
import type { Deal } from '@/types/deal';
import type { Profile } from '@/types/profile';

export interface PipelineStageConfig {
    id: string;
    title: string;
    accent: string;
    surface: string;
    probability: number;
}

export interface PipelineMetrics {
    totalValue: number;
    weightedValue: number;
    count: number;
    projected: number;
    guaranteed: number;
}

export function filterPipelineDeals(
    deals: Deal[],
    searchTerm: string,
    selectedQuarters: string[],
): Deal[] {
    const normalizedSearch = searchTerm.toLowerCase();
    return deals.filter((deal) => {
        const matchesSearch =
            deal.title.toLowerCase().includes(normalizedSearch) ||
            (deal.company || '').toLowerCase().includes(normalizedSearch);

        let matchesQuarter = true;
        if (selectedQuarters.length > 0) {
            if (!deal.expected_close_date) {
                matchesQuarter = false;
            } else {
                const date = new Date(deal.expected_close_date);
                const year = date.getUTCFullYear();
                const quarter = Math.floor(date.getUTCMonth() / 3) + 1;
                matchesQuarter = selectedQuarters.includes(`${year}-Q${quarter}`);
            }
        }

        return matchesSearch && matchesQuarter;
    });
}

export function groupDealsByStage(
    filteredDeals: Deal[],
    stages: PipelineStageConfig[],
): Record<string, Deal[]> {
    const columns: Record<string, Deal[]> = {};
    stages.forEach((stage) => {
        columns[stage.id] = [];
    });

    filteredDeals.forEach((deal) => {
        const stage = deal.stage || 'qualification';
        if (columns[stage]) {
            columns[stage].push(deal);
        } else {
            if (!columns.qualification) columns.qualification = [];
            columns.qualification.push(deal);
        }
    });

    return columns;
}

export function computePipelineMetrics(
    filteredDeals: Deal[],
    userProfile: Profile | null,
): PipelineMetrics {
    let totalValue = 0;
    let weightedValue = 0;
    let count = 0;

    filteredDeals.forEach((deal) => {
        if (deal.stage !== 'won' && deal.stage !== 'lost') {
            const numericValue = Number(deal.value || 0);
            totalValue += numericValue;
            weightedValue += (numericValue * (deal.probability || 0)) / 100;
            count++;
        }
    });

    const commissionCalc = filteredDeals.reduce(
        (acc, deal) => {
            const isActive = deal.stage !== 'won' && deal.stage !== 'lost';
            const isWon = deal.stage === 'won';
            const { commission } = calculateDealCommission(deal, userProfile?.commission_rules, 0);

            if (isActive) {
                acc.projected += commission * ((deal.probability || 0) / 100);
            } else if (isWon) {
                acc.guaranteed += commission;
            }
            return acc;
        },
        { projected: 0, guaranteed: 0 },
    );

    return { totalValue, weightedValue, count, ...commissionCalc };
}

export function formatPipelineCompactCurrency(val: number): string {
    return new Intl.NumberFormat('pt-BR', {
        notation: 'compact',
        style: 'currency',
        currency: 'BRL',
    }).format(val);
}
