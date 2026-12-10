'use client';

import { useState, type ReactNode } from 'react';
import { Target, Calculator, Megaphone, TrendingUp, FileText } from 'lucide-react';
import { GoalsTab } from '@/components/goals/tabs/GoalsTab';
import { CommissionsTab } from '@/components/goals/tabs/CommissionsTab';
import { CampaignsTab } from '@/components/goals/tabs/CampaignsTab';
import { PlanningTab } from '@/components/goals/tabs/PlanningTab';
import { StatementTab } from '@/components/goals/tabs/StatementTab';
import { UserGoalData, Campaign, Scenario } from '@/types/goal';
import { Deal } from '@/types/deal';
import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

/** Dados das abas que ainda leem o banco antigo; a aba de Metas busca os próprios na API nova. */
export interface LegacyGoalsData {
    userData: UserGoalData[]; // All users relevant data
    campaigns: Campaign[];
    scenarios: Scenario[];
    statementDeals: Deal[];
}

interface GoalsClientPageProps {
    legacy: LegacyGoalsData | null;
    currentUserId: string; // For planning module saving
}

type GoalsTabValue = 'goals' | 'commissions' | 'campaigns' | 'planning' | 'statement';

function LegacyTab({ legacy, children }: {
    legacy: LegacyGoalsData | null;
    children: (data: LegacyGoalsData) => ReactNode;
}) {
    if (!legacy) {
        return (
            <p role="alert" className="ds-type-body text-destructive-readable">
                Esta seção ainda depende do banco antigo e não pôde ser carregada.
            </p>
        );
    }
    return children(legacy);
}

export function GoalsClientPage({ legacy, currentUserId }: GoalsClientPageProps) {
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
                        <LegacyTab legacy={legacy}>{({ userData }) => <CommissionsTab users={userData} />}</LegacyTab>
                    </TabsContent>
                    <TabsContent value="campaigns" className="mt-0 outline-none">
                        <LegacyTab legacy={legacy}>{({ campaigns }) => <CampaignsTab campaigns={campaigns} />}</LegacyTab>
                    </TabsContent>
                    <TabsContent value="planning" className="mt-0 outline-none">
                        <LegacyTab legacy={legacy}>
                            {({ scenarios, userData }) => <PlanningTab scenarios={scenarios} currentUserId={currentUserId} users={userData} />}
                        </LegacyTab>
                    </TabsContent>
                    <TabsContent value="statement" className="mt-0 outline-none">
                        <LegacyTab legacy={legacy}>
                            {({ statementDeals, userData }) => <StatementTab deals={statementDeals} users={userData} />}
                        </LegacyTab>
                    </TabsContent>
                </div>
            </Tabs>
        </div>
    );
}
