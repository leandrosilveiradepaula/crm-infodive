import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const read = (path: string) =>
    readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');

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

describe('Shared operational workspace composition', () => {
    it('uses the same form, filters and panel headers for actual ticket creation and queue', () => {
        const client=read('src/app/(dashboard)/service-desk/service-desk-client.tsx');
        expect(client).toContain('<WorkspaceFrame>');
        expect(client).toContain('<FormDialogContent width="regular" showCloseButton={false}');
        expect(client).toContain('<FormDialogForm onSubmit={onCreate}');
        expect(client).toContain('<FormDialogFields>');
        expect(client).toContain('<FormDialogFooter>');
        expect(client).toContain('onCloseAutoFocus=');
        expect(client).toContain('<FilterSearch aria-label="Buscar chamados"');
        expect(client).toContain('<FilterControls>');
        expect(client).toContain('<FilterSelect aria-label="Filtrar situação dos chamados"');
        expect(client).toContain('<WorkspacePanelHeader title="Chamados"');
        expect(client).toContain('aria-pressed={selected===t.id}');
        expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('CRM_SD_SHARED_FORM_COMPOSITION');
    });
    it('preserves named ticket detail sections and a single responsive knowledge grid', () => {
        const detail=read('src/app/(dashboard)/service-desk/ticket-details.tsx');
        expect((detail.match(/<WorkspaceDetailSection aria-label=/g)||[]).length).toBe(8);
        expect(detail).toContain('transitionServiceDeskTicket');
        expect(detail).toContain('acknowledgeServiceDeskEscalation');
        const knowledge=read('src/app/(dashboard)/service-desk/knowledge/knowledge-client.tsx');
        expect(knowledge).toContain('<WorkspaceGrid>');
        expect(knowledge).toContain('<WorkspacePanel span="half"');
        expect(knowledge).toContain('data-workspace-span="half"');
        expect(read('test/e2e/run-product-journeys.mjs')).toContain('SD_SHARED_DETAIL_SECTIONS');
    });
    it('shares queue selection styling without inventing a connected mailbox', () => {
        const inbox=read('src/app/(dashboard)/inbox/page.tsx');
        const mail=read('src/components/email/EmailClient.tsx');
        const list=read('src/components/email/EmailList.tsx');
        const css=read('src/design-system/tokens.css');
        expect(inbox).toContain('connected?<EmailClient/>:<EmailConnectionRequired/>');
        expect(mail).toContain('<ConnectEmailButton />');
        expect(list).toContain('<FilterSearch');
        expect(list).toContain('data-selected={selectedEmailId === email.id}');
        expect(css).toContain('.ds-mail-message-row[data-selected="true"], .ds-ticket-row[data-selected="true"]');
        expect(css).toContain('border-inline-start-color: var(--primary)');
    });
});

describe('Shared commercial detail dialogs', () => {
    it('owns the shell and header once while retaining the opportunity drawer and account record variants', () => {
        const shared=read('src/components/layout/DetailDialogComposition.tsx');
        const account=read('src/components/customers/ViewAccountModal.tsx');
        const deal=read('src/components/pipeline/ViewDealModal.tsx');
        const css=read('src/design-system/tokens.css');
        for(const source of [account,deal]){
            expect(source).toContain('<DetailDialogContent');
            expect(source).toContain('<DetailDialogHeader');
            expect(source).toContain('<DetailDialogActions');
            expect(source).toContain('onCloseAutoFocus=');
        }
        expect(shared).toContain("placement={layout === 'inspector' ? 'opportunity' : 'center'}");
        expect(deal).toContain('layout="inspector"');
        expect(account).toContain('layout="record"');
        expect(account).not.toContain('w-[1200px]');
        expect(account).toContain('<TabsList layout="workspace" aria-label="Seções da empresa">');
        expect(account).toContain('<WorkspaceGrid>');
        expect(account).toContain('<dl className="ds-detail-record-facts">');
        expect((account.match(/<Badge variant="secondary" data-slot="tabs-count"/g)||[]).length).toBe(2);
        expect(account).not.toContain('bg-primary/20 px-1.5');
        const badge=read('src/components/ui/badge.tsx');
        expect(badge).toContain('bg-secondary text-secondary-foreground');
        expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('CRM_ACCOUNT_TAB_COUNT_CONTRAST');
        expect(account).toContain('useDialogBackgroundInert(open && !!account)');
        expect(css).toContain('.ds-detail-dialog-content {');
        expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('assertAccountDetails');
    });
});

describe('Administrative workspace composition',()=>{
  it.each(['settings','integrations','automations'])('%s adopts the shared page and panel roles',route=>{
    const page=read('src/app/(dashboard)/'+route+'/client-page.tsx');
    expect(page).toContain('<WorkspaceFrame');
    expect(page).toContain('<WorkspacePanel');
    expect(page).toContain('<WorkspacePanelHeader');
  });
  it('shares automation filters and card geometry without changing workflow mutations',()=>{
    const page=read('src/app/(dashboard)/automations/client-page.tsx');
    expect(page).toContain('<WorkspaceGrid>');
    expect(page).toContain('<FilterBar density="directory">');
    expect(page).toContain('<FilterSearch');
    expect(page).toContain('aria-pressed={filterType === filter.id}');
    expect(page).toContain('data-slot="automation-card"');
    expect(page).toContain('requireConfirmedAutomationMutation');
  });
  it('uses shared webhook draft fields and retains existing API draft semantics',()=>{
    const webhooks=read('src/components/integrations/IntegrationWebhooks.tsx');
    expect(webhooks).toContain('<FormDialogContent width="compact"');
    expect(webhooks).toContain('<FormDialogForm onSubmit={save}>');
    expect(webhooks).toContain('<FormDialogFields>');
    expect(webhooks).toContain('<FormDialogFooter>');
    expect(webhooks).toContain("addWebhook({url,events,status:'inactive'})");
    expect(webhooks).toContain('description="Sem envio externo."');
    expect(webhooks).toContain('Use HTTPS, sem credenciais.');
    expect(webhooks).toContain('aria-describedby={urlHelpId}');
    expect(webhooks).toContain('useDialogBackgroundInert(open)');
    expect(webhooks).toContain('ref={draftTrigger}');
    expect(webhooks).toContain('onCloseAutoFocus=');
    expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('CRM_WEBHOOK_FOCUS_AND_GUIDANCE');
    expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('assertAdministrativeComposition');
  });
});
