import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
const source = (path: string) => readFileSync(path, 'utf8');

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
});
