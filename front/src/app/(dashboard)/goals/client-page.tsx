'use client';

import { useState } from 'react';
import { Target, Calculator, Megaphone, TrendingUp, FileText } from 'lucide-react';
import { GoalsTab } from '@/components/goals/tabs/GoalsTab';
import { CommissionRulesTab } from '@/components/goals/tabs/CommissionRulesTab';
import { CampaignsTab } from '@/components/goals/tabs/CampaignsTab';
import { PlanningTab } from '@/components/goals/tabs/PlanningTab';
import { StatementTab } from '@/components/goals/tabs/StatementTab';
import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type GoalsTabValue = 'goals' | 'commissions' | 'campaigns' | 'planning' | 'statement';

export function GoalsClientPage() {
    const [activeTab, setActiveTab] = useState<GoalsTabValue>('goals');

    return (
        <div className="ds-workspace-stack">
            <PageHeader 
                title="Metas e Comissões" 
                description="Gerencie as metas mensais e regras de comissionamento da equipe." 
            />

            {/* Navigation Tabs */}
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as GoalsTabValue)} className="w-full">
                <TabsList layout="workspace" aria-label="Seções de metas e comissões" className="mb-3">
                    <TabsTrigger value="goals">
                        <Target className="h-4 w-4" /> Metas de Vendas
                    </TabsTrigger>
                    <TabsTrigger value="commissions">
                        <Calculator className="h-4 w-4" /> Regras de Comissão
                    </TabsTrigger>
                    <TabsTrigger value="campaigns">
                        <Megaphone className="h-4 w-4" /> Gestão de Campanhas
                    </TabsTrigger>
                    <TabsTrigger value="planning">
                        <TrendingUp className="h-4 w-4" /> Planejamento Financeiro
                    </TabsTrigger>
                    <TabsTrigger value="statement">
                        <FileText className="h-4 w-4" /> Extrato de Comissões
                    </TabsTrigger>
                </TabsList>

                {/* Content Area */}
                <div className="min-h-[600px] rounded-[var(--radius-panel)] border border-border bg-card p-4 shadow-[var(--shadow-card)]">
                    <TabsContent value="goals" className="mt-0 outline-none">
                        <GoalsTab />
                    </TabsContent>
                    <TabsContent value="commissions" className="mt-0 outline-none">
                        <CommissionRulesTab />
                    </TabsContent>
                    <TabsContent value="campaigns" className="mt-0 outline-none">
                        <CampaignsTab />
                    </TabsContent>
                    <TabsContent value="planning" className="mt-0 outline-none">
                        <PlanningTab />
                    </TabsContent>
                    <TabsContent value="statement" className="mt-0 outline-none">
                        <StatementTab />
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}
