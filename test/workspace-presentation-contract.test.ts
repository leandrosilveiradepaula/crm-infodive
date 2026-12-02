import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const read = (path: string) => readFileSync(path, 'utf8');

describe('Cross-workspace presentation contract', () => {
    it('uses one responsive summary across standard and directory workspaces', () => {
        const stats = read('src/components/layout/StatsGrid.tsx');
        expect(stats).toContain("items.length === 1 ? 'grid-cols-1' : 'grid-cols-2'");
        expect(stats).toContain('var(--ds-stat-compact-padding)');
        expect(stats).toContain('[overflow-wrap:anywhere]');
        expect(stats).not.toContain('truncate');
        const dashboard = read('src/components/dashboard/StatsWidget.tsx');
        expect(dashboard).toContain('<StatsGrid items={stats}');
        expect(dashboard).toContain("router.push('/pipeline')");
        expect(dashboard).toContain("router.push('/reports')");
        expect(dashboard).not.toContain('+12.5%');
        expect(read('src/app/(dashboard)/dashboard/client-page.tsx')).toContain("widget.id === 'stats' ? 'dashboard-stats-widget' : widget.id");
    });
    it('uses a grouped KPI band and content-sized dashboard panels without changing the default shared card presentation', () => {
        const dashboard=read('src/app/(dashboard)/dashboard/client-page.tsx');
        const stats=read('src/components/layout/StatsGrid.tsx');
        const css=read('src/design-system/tokens.css');
        const tasks=read('src/components/dashboard/TasksWidget.tsx');
        expect(dashboard).toContain('xl:grid-cols-12');
        expect(dashboard.indexOf("id: 'chart'")).toBeLessThan(dashboard.indexOf("id: 'tasks'"));
        expect(dashboard.indexOf("id: 'funnel'")).toBeLessThan(dashboard.indexOf("id: 'tasks'"));
        expect(stats).toContain("presentation = 'cards'");
        expect(read('src/components/dashboard/StatsWidget.tsx')).toContain('presentation="band"');
        expect(css).toMatch(/\.ds-dashboard-grid\s*\{[^}]*align-items: start/);
        expect(tasks).toContain('relevantTasks.slice(0, 4)');
        expect(tasks).not.toContain('overflow-y-auto');
        expect(tasks).toContain('Exibindo 4 de {relevantTasks.length}');
        expect(tasks).toContain("router.push('/activities')");
        expect(read('src/components/dashboard/RecentDealsWidget.tsx')).not.toContain('block truncate');
    });
    it.each(['goals/client-page.tsx','settings/client-page.tsx','integrations/client-page.tsx','sales/SalesList.tsx'])('%s uses the shared responsive workspace navigation', route => {
        expect(read('src/app/(dashboard)/' + route)).toContain('<TabsList layout="workspace"');
        expect(read('src/components/ui/tabs.tsx')).toContain('data-layout={layout}');
    });
    it('keeps the pipeline list discoverable without changing its filtered data or stage actions', () => {
        const pipeline = read('src/app/(dashboard)/pipeline/client-page.tsx');
        expect(pipeline).toContain('shown={filteredDeals.length}');
        expect(pipeline).toContain('data-qa-region="pipeline-table"');
        expect(pipeline).toContain('aria-label="Oportunidades"');
        expect(pipeline).toContain('Abrir oportunidade');
        expect(pipeline).toContain('onDragEnd={onDragEnd}');
        expect(pipeline).toContain('aria-pressed={isSelected}');
    });
    it('keeps proposal status controls and open action keyboard accessible', () => {
        const list = read('src/components/proposals/ProposalsTab.tsx');
        const row = read('src/components/proposals/ProposalRow.tsx');
        expect(list).toContain('aria-pressed={statusFilter === status.id}');
        expect(list).toContain('onClick={onGenerate}');
        expect(list).toContain('fetchProposals(dealId)');
        expect(row).toContain('Abrir proposta');
        expect(row).toContain('onClick={() => onView(proposal)}');
        expect(row).toContain('formatCurrency(proposal.total)');
    });
    it('records incomplete isolated route cases without claiming matrix certification', () => {
        const runner = read('test/e2e/run-authenticated-smoke.mjs');
        expect(runner).toContain('routeCaseFailureCount += 1');
        expect(runner).toContain('CRM_ROUTE_CASE_DIAGNOSTIC=');
        expect(runner).toContain('if (!local) throw error');
        expect(runner).toContain('if (routeCaseFailureCount)');
        expect(runner).toContain('matrix NOT certified');
    });
    it('exposes unavailable service desk states and does not invent connectivity', () => {
        expect(read('src/app/(dashboard)/service-desk/page.tsx')).toContain('Nenhum banco alternativo será utilizado.');
        expect(read('src/app/(dashboard)/service-desk/knowledge/page.tsx')).toContain('Não autorizado ou conhecimento indisponível.');
        expect(read('src/components/email/EmailClient.tsx')).toContain('<ConnectEmailButton />');
        for (const route of ['service-desk/page.tsx', 'service-desk/knowledge/page.tsx']) {
            const page = read('src/app/(dashboard)/' + route);
            expect(page).toContain('<UnavailableWorkspaceState description=');
            expect(page).not.toContain('icon={AlertCircle}');
        }
        const state = read('src/components/layout/UnavailableWorkspaceState.tsx');
        expect(state).toContain("'use client'");
        expect(state).toContain('<PremiumEmptyState icon={AlertCircle}');
    });
});
