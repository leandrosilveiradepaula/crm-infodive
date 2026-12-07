import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const source = (path: string) =>
    readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');

describe('CRM #214 B3 module presentation', () => {
    it('keeps remaining workspace routes on shared B1/B2 layout primitives', () => {
        for (const path of [
            'src/app/(dashboard)/activities/client-page.tsx',
            'src/app/(dashboard)/contracts/client-page.tsx',
            'src/app/(dashboard)/products/client-page.tsx',
            'src/app/(dashboard)/reports/client-page.tsx',
            'src/app/(dashboard)/goals/client-page.tsx',
            'src/app/(dashboard)/integrations/client-page.tsx',
        ]) expect(source(path)).toContain("@/components/layout/PageHeader");
    });

    it('does not hide contract actions solely behind hover and labels activity view controls', () => {
        const contracts = source('src/app/(dashboard)/contracts/client-page.tsx');
        const activities = source('src/app/(dashboard)/activities/client-page.tsx');
        expect(contracts).toContain('<RowActionsMenu');
        expect(contracts).toContain("onAction:()=>void openContract(c.id)");
        expect(source('src/components/ui/row-actions-menu.tsx')).not.toContain('group-hover:opacity-100');
        expect(activities).toContain('aria-label="Visualização em lista"');
        expect(activities).toContain('aria-pressed={viewMode === \'calendar\'}');
    });

    it('migrates the reviewed operational modules to shared controls instead of shell-only styling', () => {
        const serviceDesk = source('src/app/(dashboard)/service-desk/service-desk-client.tsx');
        const knowledge = source('src/app/(dashboard)/service-desk/knowledge/knowledge-client.tsx');
        const automations = source('src/app/(dashboard)/automations/client-page.tsx');
        const settings = source('src/app/(dashboard)/settings/client-page.tsx');

        for (const content of [serviceDesk, knowledge]) {
            expect(content).toContain("@/components/ui/button");
            expect(content).toContain("@/components/ui/input");
            expect(content).toContain("@/components/ui/textarea");
            expect(content).toContain("@/components/layout/PageHeader");
        }
        expect(automations).toContain('<Button');
        expect(automations).not.toContain('text-white px-8 py-3.5 rounded-2xl');
        const composition = source('src/components/layout/WorkspaceComposition.tsx');
        const tokens = source('src/design-system/tokens.css');
        expect(settings).toContain('<WorkspaceFrame>');
        expect(composition).toContain("cn('ds-workspace-stack min-w-0', className)");
        expect(tokens).toMatch(/\.ds-workspace-stack\s*\{[^}]*padding-block-end:\s*var\(--ds-workspace-bottom\)/);
        expect(settings).toContain('<PageHeader');
        expect(settings).toContain('<TabsList layout="workspace"');
        expect(settings).toContain('<WorkspacePanel>');
        expect(composition).toContain("cn('ds-workspace-panel', className)");
        expect(tokens).toMatch(/\.ds-workspace-panel,\s*\.ds-dashboard-widget\s*\{[^}]*padding:\s*var\(--ds-workspace-panel-padding\);[^}]*border-radius:\s*var\(--radius-panel\);[^}]*background:\s*var\(--card\);/);
        for (const section of ['general', 'branding', 'profile', 'pipeline', 'users', 'security', 'audit']) {
            expect(settings).toContain(`<TabsTrigger value="${section}"`);
            expect(settings).toContain(`<TabsContent value="${section}"`);
        }
    });
    it('keeps icon-based empty states inside a Client Component boundary', () => {
        // Passing Lucide React components as function-valued props from a Server
        // Component to a Client Component breaks Next.js prerendering.
        for (const path of [
            'src/app/(dashboard)/price-lists/page.tsx',
        ]) {
            const page = source(path);
            expect(page.trimStart().startsWith("'use client';")).toBe(true);
            expect(page).toContain('<PremiumEmptyState icon={');
        }
    });

    it('uses the existing live sales workspace rather than an unconditional orders empty state', () => {
        const salesPage = source('src/app/(dashboard)/sales/page.tsx');
        const ordersRedirect = source('src/app/(dashboard)/sales-orders/page.tsx');
        expect(salesPage).toContain('initialTab={tab === \'orders\' ? \'orders\' : \'dashboard\'}');
        expect(ordersRedirect).toContain("permanentRedirect('/sales?tab=orders')");
        expect(ordersRedirect).not.toContain('Nenhum pedido recente');
    });

    it('labels analytics empty states and does not present fixed trend copy as data', () => {
        const reports = source('src/app/(dashboard)/reports/client-page.tsx');
        const charts = source('src/components/charts/ReportsCharts.tsx');

        expect(reports).not.toContain('description: "+12.5%"');
        expect(reports).not.toContain('description: "+2.1%"');
        expect(reports).not.toContain('description: "+3 dias"');
        expect(charts).toContain('function EmptyChartState');
        expect(charts).toContain('Sem dados para os filtros selecionados.');
    });

    it('keeps report search usable beside filters and automation recipes reachable without a hidden carousel', () => {
        const reports = source('src/app/(dashboard)/reports/client-page.tsx');
        const automations = source('src/app/(dashboard)/automations/client-page.tsx');

        expect(reports).toContain('md:min-w-[18rem]');
        expect(reports).toContain('md:flex-[1_1_34rem]');
        const composition = source('src/components/layout/WorkspaceComposition.tsx');
        const tokens = source('src/design-system/tokens.css');
        expect(automations).toContain('<WorkspaceGrid layout="catalog">');
        expect(composition).toContain('data-workspace-layout={layout}');
        expect(tokens).toMatch(/\.ds-workspace-grid\s*\{[^}]*grid-template-columns:\s*minmax\(0,1fr\)/);
        expect(tokens).toMatch(/@media \(min-width: 640px\)\s*\{\s*\.ds-workspace-grid\[data-workspace-layout="catalog"\]\s*\{\s*grid-template-columns:\s*repeat\(2,minmax\(0,1fr\)\)/);
        expect(tokens).toMatch(/@media \(min-width: 1280px\)\s*\{\s*\.ds-workspace-grid\[data-workspace-layout="catalog"\]\s*\{\s*grid-template-columns:\s*repeat\(4,minmax\(0,1fr\)\)/);
        expect(source('test/e2e/run-authenticated-smoke.mjs')).toContain('catalogGeometry');
        expect(automations).not.toContain('overflow-x-auto pb-6 -mx-4 px-4 no-scrollbar');
    });

});
