import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const source = (path: string) =>
    readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');

describe('shared operational row actions', () => {
    it('uses the vertical trigger, accessible menu and one deferred selection callback', () => {
        const menu=source('src/components/ui/row-actions-menu.tsx');
        for (const term of ['MoreVertical','data-slot="row-actions-trigger"','aria-label={label}','onCloseAutoFocus','pending.current = null','button.focus({ preventScroll: true })','action.onAction(button)','onSelect=','event.stopPropagation()','if (!items.length) return null','items.every(action => action.disabled)']) expect(menu).toContain(term);
    });
    it('uses the shared menu in the commercial and operational record lists', () => {
        for (const path of [
            'src/components/leads/LeadsTable.tsx','src/components/contacts/ContactsTable.tsx','src/components/customers/CustomersTable.tsx','src/components/products/ProductsTable.tsx',
            'src/app/(dashboard)/pipeline/client-page.tsx','src/app/(dashboard)/reports/client-page.tsx','src/app/(dashboard)/contracts/client-page.tsx','src/app/(dashboard)/price-lists/page.tsx',
            'src/app/(dashboard)/sales/tabs/OrdersTab.tsx','src/app/(dashboard)/sales/tabs/InstallmentsTab.tsx','src/app/(dashboard)/sales/tabs/CommissionsTab.tsx','src/components/goals/tabs/StatementTab.tsx',
            'src/app/(dashboard)/activities/client-page.tsx','src/app/(dashboard)/automations/client-page.tsx','src/components/settings/UsersSettings.tsx','src/app/(dashboard)/service-desk/service-desk-client.tsx',
        ]) expect(source(path)).toContain('<RowActionsMenu');
        const products=source('src/components/products/ProductsTable.tsx');
        for (const callback of ['onEdit &&','onDuplicate &&','onDelete &&']) expect(products).toContain(callback);
        expect(source('src/components/settings/UsersSettings.tsx')).toContain("disabled:user.id === currentUser?.id || user.status === 'inactive'");
    });
    it('keeps nested list menus inside the active dialog and preserves legal row actions', () => {
        const menu=source('src/components/ui/row-actions-menu.tsx');
        expect(menu).toContain("closest<HTMLElement>('[data-row-menu-scope], [role=\"dialog\"]')");
        expect(menu).toContain('collisionBoundary={portalContainer ?? undefined}');
        expect(source('src/components/ui/dropdown-menu.tsx')).toContain('container={portalContainer ?? undefined}');
        for(const path of [
            'src/components/proposals/ProposalRow.tsx','src/components/shared/DocumentsTab.tsx',
            'src/components/customers/PostSalesTab.tsx','src/components/pipeline/product-row/ProductRowHeader.tsx',
            'src/components/pipeline/ProductDetailsTable.tsx','src/components/pipeline/TechnicalDetailsEditor.tsx',
            'src/components/goals/tabs/CampaignsTab.tsx','src/app/(dashboard)/service-desk/knowledge/knowledge-client.tsx',
            'src/components/integrations/IntegrationKeys.tsx','src/components/integrations/IntegrationWebhooks.tsx',
            'src/components/leads/LeadCard.tsx','src/components/contacts/ContactCard.tsx',
            'src/components/customers/CustomerCard.tsx','src/components/products/ProductCard.tsx',
            'src/components/dashboard/RecentDealsWidget.tsx',
        ]) expect(source(path)).toContain('<RowActionsMenu');
        const products=source('src/components/pipeline/product-row/ProductRowHeader.tsx');
        expect(products).toContain("isEditing && {label:'Remover item'");
        const docs=source('src/components/shared/DocumentsTab.tsx');
        expect(docs).toContain('disabled:deletingId === doc.id');
        const hooks=source('src/components/integrations/IntegrationWebhooks.tsx');
        expect(hooks).toContain("row.canDelete && {label:'Excluir rascunho'");
        expect(hooks).toContain("status:'inactive'");
    });
    it('isolates the actual modal menu and restores original inert state and focus', () => {
        const menu=source('src/components/ui/row-actions-menu.tsx');
        for(const term of ['modal={true}','sibling.inert = true','previous.set(sibling, sibling.inert)','element.inert = wasInert','observer.disconnect()','restoreIsolation();','ref={bindMenu}']) expect(menu).toContain(term);
        const qa=source('test/e2e/run-authenticated-smoke.mjs');
        expect(qa).toContain('CRM_ROW_MENU_DIAGNOSTIC=');
        expect(qa).toContain("screenshotName+'.png'");
        expect(qa).toContain('element.contains(document.activeElement)');
        expect(qa).toContain('CRM_ROW_MENU_A11Y_REVIEW=');
        expect(qa).toContain('await assertSkipNavigation(page)');
        expect(qa).toContain('const closedReport = await runAxe(page, source)');
        expect(qa).toContain('rowMenuAccessibilityDisposition(report, closedReport, proof)');
        const shell=source('src/components/layout/DashboardShell.tsx');
        expect(shell).toContain('href="#crm-workspace-content"');
        expect(shell).toContain('id="crm-workspace-content" tabIndex={-1}');
    });
    it('associates mounted dialogs with their controlled triggers without dangling ID references', () => {
        const fixture=source('test/e2e/component-qa/main.tsx');
        const installments=source('src/app/(dashboard)/sales/tabs/InstallmentsTab.tsx');
        expect(fixture).toContain('aria-controls={open ? dialogId : undefined}');
        expect(fixture).toContain('<DialogContent id={dialogId}>');
        expect(installments).toContain('aria-controls={isAIOpen ? reconciliationDialogId : undefined}');
        expect(installments).toContain('<DialogContent id={reconciliationDialogId}');
        const qa=source('test/e2e/run-component-a11y.mjs');
        expect(qa).toContain('CRM_DIALOG_CLOSED_CONTROL_ASSOCIATION');
        expect(qa).toContain('CRM_DIALOG_OPEN_CONTROL_ASSOCIATION');
    });
    it('uses the same menu for draft editors without replacing field editing or save', () => {
        const contracts = [
            // PlanningTab, ProductDetailsTable and WonDealWizard were decomposed (Etapa 4); the row menus live in these subcomponents.
            ['src/components/goals/planning/PlanningStaffAccordion.tsx', 'Remover cargo'],
            ['src/components/goals/planning/PlanningScenariosModal.tsx', 'Excluir cenário'],
            ['src/components/pipeline/ProductBundleEditor.tsx', 'Remover subitem', 'handleRemoveItem(idx)'],
            ['src/components/pipeline/won-deal/StepOrderReview.tsx', 'Remover produto', 'formData.products.filter'],
            ['src/components/automations/NewAutomationModal.tsx', 'Remover condição', 'Remover ação'],
        ];
        for(const [path, ...terms] of contracts) {
            const text=source(path);expect(text).toContain('<RowActionsMenu');
            for(const term of terms) expect(text).toContain(term);
        }
    });
});
