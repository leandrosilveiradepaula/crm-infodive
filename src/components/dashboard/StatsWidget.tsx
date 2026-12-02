'use client';
import { useRouter } from 'next/navigation';
import { DollarSign, Target, TrendingUp, Activity } from 'lucide-react';
import { formatCompact } from '../../utils/analytics';
import type { DashboardMetrics } from '../../hooks/useDashboardMetrics';

import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';

interface StatsWidgetProps {
    metrics: DashboardMetrics;
}

export const StatsWidget = ({ metrics }: StatsWidgetProps) => {
    const router = useRouter();

    const stats: StatItem[] = [
        {
            label: "Pipeline ativo",
            value: formatCompact(metrics.totalPipeline),
            description: `${metrics.totalDeals - metrics.wonDeals - metrics.lostDeals} oportunidades ativas`,
            icon: DollarSign,
            tone: "primary",
            onClick: () => router.push('/pipeline')
        },
        {
            label: "Previsão ponderada",
            value: formatCompact(metrics.weightedForecast),
            description: "Baseada em probabilidade",
            icon: Target,
            tone: "info",
            onClick: () => router.push('/pipeline')
        },
        {
            label: "Ganhos no mês",
            value: formatCompact(metrics.wonThisMonth),
            description: "Fechamentos no mês atual, nos filtros selecionados",
            icon: TrendingUp,
            tone: "success",
            onClick: () => router.push('/pipeline')
        },
        {
            label: "Taxa de conversão",
            value: metrics.winRate.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + "%",
            description: `${metrics.wonDeals} ganhos / ${metrics.wonDeals + metrics.lostDeals} fechados`,
            icon: Activity,
            tone: "primary",
            onClick: () => router.push('/reports')
        },
    ];

    return <StatsGrid items={stats} presentation="band" />;
};
