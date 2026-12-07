import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const source = (path: string) =>
    readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');
describe('Commercial directory usability and honest actions', () => {
    it.each(['leads', 'contacts', 'customers'])('%s shares the compact directory summary and result recovery', route => {
        const page = source('src/app/(dashboard)/' + route + '/client-page.tsx');
        expect(page).toContain('<StatsGrid density="directory"');
        expect(page).toContain('<DirectoryResults shown=');
        expect(page).toContain('onReset={clearFilters}');
        expect(page).toContain("length > 0 && (view === 'cards'");
        expect(page).toContain('ViewToggle view={view}');
    });
    it.each(['leads', 'contacts', 'customers', 'products'])('%s defaults to list and shares compact directory layout', route => {
        const page = source('src/app/(dashboard)/' + route + '/client-page.tsx');
        expect(page).toContain("useState<ViewMode>('list')");
        expect(page).toContain('density="directory"');
        expect(page).toContain('<FilterBar density="directory">');
        expect(page).toContain('<FilterControls>');
        expect(page).toContain('<FilterSearch');
        expect(source('src/components/layout/FilterBar.tsx')).toContain('className="ds-directory-filter-controls"');
        expect(page).toContain('ViewToggle view={view}');
    });
    it('uses one semantic table geometry for the four directories and report rows', () => {
        for (const file of ['leads/LeadsTable', 'contacts/ContactsTable', 'customers/CustomersTable', 'products/ProductsTable']) {
            const table = source('src/components/' + file + '.tsx');
            expect(table).toContain('ds-directory-data ds-type-table');
            expect(table).toContain('ds-type-table-heading');
            expect(table).not.toContain('px-4 py-3');
        }
        expect(source('src/app/(dashboard)/reports/client-page.tsx')).toContain('ds-directory-data ds-type-table');
        expect(source('src/design-system/tokens.css')).toContain('.ds-directory-data th, .ds-directory-data td');
    });
    it('retains the existing data and mutation contracts without adding business features', () => {
        const leads = source('src/app/(dashboard)/leads/client-page.tsx');
        const contacts = source('src/app/(dashboard)/contacts/client-page.tsx');
        const companies = source('src/app/(dashboard)/customers/client-page.tsx');
        expect(leads).toContain('const [leads] = useState<Lead[]>(initialLeads)');
        expect(leads).toContain('await deleteLead(lead.id)');
        expect(contacts).toContain('setContacts(initialContacts)');
        expect(contacts).toContain('await deleteContact(id)');
        expect(companies).toContain('await deleteAccount(id)');
        expect(companies).toContain('disabled aria-label="Exportação CSV indisponível"');
        expect(companies).not.toContain('buildCustomerCsv');
    });
    it('keeps table actions independently accessible and table scrolling local', () => {
        for (const file of ['leads/LeadsTable', 'contacts/ContactsTable', 'customers/CustomersTable']) {
            const table = source('src/components/' + file + '.tsx');
            expect(table).toContain('tabIndex={0} data-qa-region="directory-table"');
            expect(table).toContain('overflow-x-auto');
            expect(table).toContain('min-w-[var(--ds-directory-table-min-width)]');
            expect(table).toContain('>Ações</th>');
        }
        const companies = source('src/components/customers/CustomersTable.tsx');
        expect(companies).not.toContain('onClick={() => onView?.(account)}');
        expect(companies).toContain('Abrir empresa');
    });
    it('preserves every desktop field in the compact native mobile table and keeps its action in view', () => {
        const css = source('src/design-system/tokens.css');
        expect(css).toContain('.ds-directory-responsive { min-inline-size: 0; table-layout: fixed; }');
        expect(css).toContain('.ds-directory-responsive :is(th, td):not(:first-child):not(:last-child) { display: none; }');
        expect(css).toContain('.ds-directory-mobile-details { display: none; }');
        for (const [file, labels] of [
            ['leads/LeadsTable', ['Empresa', 'E-mail', 'Status', 'Interesse']],
            ['contacts/ContactsTable', ['E-mail', 'Telefone', 'Empresa', 'Cargo']],
            ['customers/CustomersTable', ['CNPJ', 'Segmento', 'Cidade / UF', 'Status', 'Contatos']],
            ['products/ProductsTable', ['SKU', 'Fabricante', 'Categoria']],
        ] as const) {
            const table = source('src/components/' + file + '.tsx');
            expect(table).toContain('md:min-w-[var(--ds-directory-table-min-width)]');
            expect(table).toContain('ds-directory-responsive');
            expect(table).toContain('<DirectoryMobileDetails fields={[');
            for (const label of labels) expect(table).toContain("['" + label + "',");
        }
        const details = source('src/components/layout/DirectoryMobileDetails.tsx');
        expect(details).toContain('<dt>{label}</dt><dd>{value}</dd>');
        const qa = source('test/e2e/run-authenticated-smoke.mjs');
        expect(qa).toContain('same(values.map(text), cells.slice(1,-1).map(text))');
        expect(qa).toContain('node.scrollWidth <= node.clientWidth + 1 && node.scrollLeft === 0');
        expect(qa).toContain("state:'directory-row-menu'");
        // The exact seeded SKU must be visible in the actual catalog table at
        // either breakpoint; a hidden duplicate cannot satisfy the assertion.
        expect(qa).toContain("page.getByRole('table', { name: 'Produtos', exact: true })");
        expect(qa).toContain(".getByText(expectedSku, { exact: true }).and(page.locator(':visible'))");
        expect(qa).not.toContain('getByText(expectedSku, { exact: true }).first()');
    });
    it('does not simulate research persistence or call it verified internet research', () => {
        const lead = source('src/app/(dashboard)/leads/client-page.tsx');
        const modal = source('src/components/leads/LeadEnrichmentModal.tsx');
        expect(lead).toContain('onEnrich={onEnrichSubmit}');
        expect(modal).not.toContain('Aplicar Dados');
        expect(modal).toContain('Nenhum dado é gravado no lead');
        expect(modal).toContain('Não é uma pesquisa verificada na internet.');
        expect(modal).toContain("fetch('/api/gemini/enrich'");
        expect(modal).toContain('useDialogBackgroundInert(isOpen)');
        expect(modal).toContain('onEnrich(result)');
        expect(modal).toContain('JSON.stringify({ company, website })');
        expect(modal).toContain('Concluir consulta');
    });
});
