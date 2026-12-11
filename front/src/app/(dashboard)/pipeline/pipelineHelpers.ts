import type { Deal } from '@/types/deal';

export interface PipelineStageConfig {
    id: string;
    title: string;
    accent: string;
    surface: string;
    probability: number;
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

export function formatPipelineCompactCurrency(val: number): string {
    return new Intl.NumberFormat('pt-BR', {
        notation: 'compact',
        style: 'currency',
        currency: 'BRL',
    }).format(val);
}
