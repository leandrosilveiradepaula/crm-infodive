'use client';

import { BarChart3, Target } from 'lucide-react';
import {
    Bar,
    BarChart,
    CartesianGrid,
    Cell,
    Pie,
    PieChart,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from 'recharts';
import { AccessibleChart } from '@/components/charts/AccessibleChart';
import { formatCurrency } from '@/utils/format';
import type { EntityDataPoint, StatusDataPoint } from '@/app/(dashboard)/sales/tabs/dashboard-metrics';

interface SalesSecondaryChartsProps {
    statusData: StatusDataPoint[];
    entityData: EntityDataPoint[];
}

export function SalesSecondaryCharts({ statusData, entityData }: SalesSecondaryChartsProps) {
    return (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            {/* Status Distribution (Pie) */}
            <div className="lg:col-span-2 rounded-[var(--radius-panel)] border border-border bg-card p-8 flex flex-col shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center gap-2 mb-6">
                    <div className="p-2 rounded-[var(--radius-panel)] bg-warning-subtle">
                        <Target className="w-4 h-4 text-warning-readable" />
                    </div>
                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Distribuição por Status</h3>
                </div>
                <div className="h-[240px] w-full">
                    <AccessibleChart
                        label="Pedidos por situação"
                        entries={statusData.map((point) => `${point.name}: ${point.value} pedidos`)}
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                                <Pie
                                    data={statusData}
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={55}
                                    outerRadius={75}
                                    paddingAngle={5}
                                    dataKey="value"
                                    animationBegin={0}
                                    animationDuration={1500}
                                >
                                    {statusData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                    ))}
                                </Pie>
                                <Tooltip
                                    content={({ active, payload }) => {
                                        if (active && payload && payload.length) {
                                            return (
                                                <div className="glass-card p-3 border border-border/50 text-metadata-ui shadow-overlay-ui">
                                                    <p className="font-bold text-foreground">{payload[0].name}</p>
                                                    <p className="text-primary mt-1 font-semibold">{payload[0].value} Pedido(s)</p>
                                                </div>
                                            );
                                        }
                                        return null;
                                    }}
                                />
                            </PieChart>
                        </ResponsiveContainer>
                    </AccessibleChart>
                </div>
            </div>

            {/* Sales Volume by Entity (Bar) */}
            <div className="lg:col-span-3 rounded-[var(--radius-panel)] border border-border bg-card p-8 flex flex-col shadow-control-ui transition-all hover:shadow-card-ui">
                <div className="flex items-center gap-2 mb-6">
                    <div className="p-2 rounded-[var(--radius-panel)] bg-success-subtle">
                        <BarChart3 className="w-4 h-4 text-success-readable" />
                    </div>
                    <h3 className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Volume por Faturamento</h3>
                </div>
                <div className="h-[240px] w-full">
                    <AccessibleChart
                        label="Volume de vendas por faturamento"
                        entries={entityData.map((point) => `${point.name}: ${formatCurrency(point.value)}`)}
                    >
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={entityData} layout="vertical" margin={{ left: 40, right: 40 }}>
                                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border)" />
                                <XAxis type="number" hide />
                                <YAxis
                                    dataKey="name"
                                    type="category"
                                    axisLine={false}
                                    tickLine={false}
                                    tick={false}
                                />
                                <Tooltip
                                    cursor={{ fill: 'var(--muted)', fillOpacity: 0.2 }}
                                    content={({ active, payload }) => {
                                        if (active && payload && payload.length) {
                                            return (
                                                <div className="glass-card p-3 border border-border/50 text-metadata-ui shadow-overlay-ui">
                                                    <p className="font-bold text-foreground">{payload[0].payload.name}</p>
                                                    <p className="text-foreground mt-1 font-semibold">{formatCurrency(Number(payload[0].value) || 0)}</p>
                                                </div>
                                            );
                                        }
                                        return null;
                                    }}
                                />
                                <Bar
                                    dataKey="value"
                                    radius={[0, 4, 4, 0]}
                                    animationDuration={1500}
                                    barSize={30}
                                >
                                    {entityData.map((entry, index) => (
                                        <Cell
                                            key={`cell-${index}`}
                                            fill={entry.name === 'Infodive' ? 'var(--primary)' : 'var(--success)'}
                                        />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </AccessibleChart>
                </div>
            </div>
        </div>
    );
}
