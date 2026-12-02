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
    it('uses one grouped KPI band and central content-sized workspace composition', () => {
        const dashboard=read('src/app/(dashboard)/dashboard/client-page.tsx');
        const stats=read('src/components/layout/StatsGrid.tsx');
        const css=read('src/design-system/tokens.css');
        const tasks=read('src/components/dashboard/TasksWidget.tsx');
        expect(dashboard).toContain('<WorkspaceGrid');
        expect(dashboard).toContain('data-workspace-span={widget.span}');
        expect(dashboard.indexOf("id: 'chart'")).toBeLessThan(dashboard.indexOf("id: 'tasks'"));
        expect(dashboard.indexOf("id: 'funnel'")).toBeLessThan(dashboard.indexOf("id: 'tasks'"));
        expect(stats).toContain('data-presentation="band"');
        expect(stats).not.toContain("presentation?:");
        expect(read('src/components/dashboard/StatsWidget.tsx')).toContain('<StatsGrid items={stats} />');
        expect(css).toMatch(/\.ds-workspace-grid\s*\{[^}]*align-items: start/);
        expect(css).toContain('--ds-workspace-panel-padding: var(--ds-card-padding-inline)');
        expect(css).toContain('--ds-report-chart-height: var(--ds-workspace-chart-height)');
        expect(css).toContain('--ds-dashboard-chart-height: var(--ds-workspace-chart-height)');
        expect(tasks).toContain('relevantTasks.slice(0, 4)');
        expect(tasks).not.toContain('overflow-y-auto');
        expect(tasks).toContain('Exibindo 4 de {relevantTasks.length}');
        expect(tasks).toContain("router.push('/activities')");
        expect(read('src/components/dashboard/RecentDealsWidget.tsx')).not.toContain('block truncate');
    });
    it.each(['dashboard/client-page.tsx','reports/client-page.tsx','sales/tabs/DashboardTab.tsx'])('%s consumes the shared frame and panel grid', route => {
        const page=read('src/app/(dashboard)/'+route);
        expect(page).toContain('<WorkspaceFrame');
        expect(page).toContain('<WorkspaceGrid');
        expect(page).toContain('<WorkspacePanel');
        expect(page).not.toContain('xl:grid-cols-12');
    });
    it('owns KPI separator geometry once for every density', () => {
        const css=read('src/design-system/tokens.css');
        const runner=read('test/e2e/run-authenticated-smoke.mjs');
        expect(css).toContain('.ds-stats-band { gap: var(--ds-summary-separator)');
        expect(css).not.toContain('gap: var(--ds-directory-summary-gap);');
        expect(runner).toContain("['summary-gap', '--ds-summary-separator'");
        expect(runner).toContain("['summary-column-gap', '--ds-summary-separator'");
    });
    it.each(['leads','customers','contacts','products'])('%s uses the shared directory frame and record grid', route => {
        const page=read('src/app/(dashboard)/'+route+'/client-page.tsx');
        expect(page).toContain('<WorkspaceFrame');
        expect(page).toContain('<DirectoryCardGrid>');
        expect(page).toContain('<FilterBar density="directory">');
        expect(page).toContain('<DirectoryResults');
        expect(page).not.toContain('grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4');
        expect(page).not.toContain('gap-4 pb-20');
    });
    it.each(['leads','customers','contacts','products','activities','contracts','pipeline'])('%s consumes shared filter search instead of owning icon and input geometry', route => {
        const page=read('src/app/(dashboard)/'+route+'/client-page.tsx');
        const filter=page.slice(page.indexOf('<FilterBar'),page.indexOf('</FilterBar>'));
        expect(filter).toContain('<FilterSearch');
        expect(filter).not.toContain('<ThemeInput');
        expect(filter).not.toContain('<Search ');
        if(route!=='pipeline') {
            expect(filter).toContain('<FilterControls');
            expect(filter).toMatch(/<FilterSelect(?:Trigger)?\b/);
            expect(filter).not.toContain('<ThemeSelect');
        }
    });
    it('centralizes filter geometry and view switches without replacing native or Radix behavior', () => {
        const shared=read('src/components/layout/FilterBar.tsx');
        const css=read('src/design-system/tokens.css');
        const toggle=read('src/components/ui/ViewToggle.tsx');
        const activities=read('src/app/(dashboard)/activities/client-page.tsx');
        expect(shared).toContain('<ThemeInput {...props}');
        expect(shared).toContain('<ThemeSelect {...props}');
        expect(shared).toContain('<SelectTrigger {...props}');
        expect(css).toContain('--ds-filter-control-height: var(--ds-control-height-large);');
        expect(css).toContain('padding-inline-start: var(--ds-filter-search-text-offset)');
        expect(toggle).toContain('export function ViewToggleGroup');
        expect(toggle).toContain('export function ViewToggleButton');
        expect(toggle).toContain('aria-pressed={selected}');
        expect(activities).toContain('<ViewToggleGroup>');
        expect(activities).toContain("aria-pressed={viewMode === 'calendar'}");
        expect(activities).toContain('<WorkspaceFrame>');
        expect(read('src/app/(dashboard)/contracts/client-page.tsx')).toContain('<WorkspaceFrame');
        expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('assertSharedFilterComposition');
    });
    it('uses the same semantic panel header in the dashboard, reports and sales', () => {
        const shared=read('src/components/layout/WorkspaceComposition.tsx');
        expect(shared).toContain('variant="sectionTitle"');
        expect(shared).toContain('ds-workspace-panel-header');
        expect(read('src/components/dashboard/DashboardWidgetParts.tsx')).toContain('<WorkspacePanelHeader');
        for(const path of ['reports/client-page.tsx','sales/tabs/DashboardTab.tsx'])expect(read('src/app/(dashboard)/'+path)).toContain('<WorkspacePanelHeader');
        expect(read('src/app/(dashboard)/pipeline/client-page.tsx')).toContain('<StatsGrid items={stats} density="compact"');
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
