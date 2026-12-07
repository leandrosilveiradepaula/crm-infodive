import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const read = (path: string) =>
  readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');
const lead = 'src/components/leads/LeadFormModal.tsx';
const contact = 'src/components/contacts/ContactFormModal.tsx';
const customer = 'src/components/customers/CustomerFormModal.tsx';
const product = 'src/components/products/ProductFormModal.tsx';
const shared = 'src/components/layout/FormDialogComposition.tsx';
const idMarker = (prop: string, key: string) =>
  prop + '={' + String.fromCharCode(96) + '${formId}-' + key + String.fromCharCode(96) + '}';

describe('Authenticated CRM create dialogs have real accessible semantics', () => {
  it.each([lead, contact, customer, product])('%s shares semantic geometry, readable actions and inert background', path => {
    const s = read(path);
    expect(s).toContain('useDialogBackgroundInert');
    expect(s).toContain('const formId = useId();');
    for (const part of ['FormDialogContent', 'FormDialogHeader', 'FormDialogForm', 'FormDialogFields', 'FormDialogFooter']) {
      expect(s).toContain('<' + part);
    }
    expect(read('src/design-system/tokens.css')).toContain('max-height: var(--ds-form-dialog-max-height);');
    expect(s).toContain('<Button type="submit" disabled={loading} size="lg"');
    expect(s).not.toContain('bg-gradient-to-br from-primary/10');
    expect(s).not.toContain('text-white font-black rounded-[var(--radius-panel)]');
  });

  it('binds every native Lead input and select to its visible label', () => {
    const s = read(lead);
    for (const key of ['company', 'contact', 'email', 'phone', 'interest']) {
      expect(s).toContain(idMarker('htmlFor', key));
      expect(s).toContain(idMarker('id', key));
    }
  });

  it('binds all Contact fields and the company selector', () => {
    const s = read(contact);
    for (const key of ['account', 'name', 'role', 'email', 'linkedin', 'mobile', 'landline']) {
      expect(s).toContain(idMarker('htmlFor', key));
      expect(s).toContain(idMarker('id', key));
    }
    expect(s).toContain('aria-label="Empresa"');
  });

  it('names Customer fields, the three selectors and add/remove tag actions', () => {
    const s = read(customer);
    for (const key of ['name', 'cnpj', 'ie', 'segment', 'type', 'status',
      'payment', 'tags', 'zip', 'street', 'number', 'neighborhood', 'city', 'state']) {
      expect(s).toContain(idMarker('htmlFor', key));
      expect(s).toContain(idMarker('id', key));
    }
    expect(s).toContain('description="Gerenciar informações, contatos e endereço da empresa."');
    expect(read(shared)).toContain('<DialogDescription');
    expect(s).toContain('aria-label="Adicionar tag"');
    expect(s).toContain('aria-label={');
    expect(s).toContain('Remover tag');
  });

  it('protects real company create footer against clipping and close-button overlap', () => {
    const customerSource = read(customer);
    const qa = read('test/e2e/run-authenticated-smoke.mjs');
    const css = read('src/design-system/tokens.css');
    expect(customerSource).toContain('</FormDialogFields>');
    expect(customerSource.indexOf('</FormDialogFields>')).toBeLessThan(customerSource.indexOf('<FormDialogFooter>'));
    expect(css).toContain('.ds-form-dialog-fields {');
    expect(css).toContain('overflow-y: auto;');
    expect(css).toContain('.ds-form-dialog-footer {');
    expect(css).toContain('padding-inline-end: max(var(--ds-form-dialog-padding), var(--ds-form-dialog-close-space));');
    expect(qa).toContain('assertFormDialogComposition');
    expect(qa).toContain('const submitVisible = await formDialog.getByRole');
    expect(qa).toContain('submitActionVisible: submitVisible');
  });

  it('restores the previous inert state after closing any modal', () => {
    const hook = read('src/components/ui/useDialogBackgroundInert.ts');
    expect(hook).toContain("if (!open) return;");
    expect(hook).toContain('shell.inert = true;');
    expect(hook).toContain('shell.inert = previouslyInert;');
  });

  it('keeps readable descriptions and optional header actions on separate rows at every width', () => {
    const leadSource = read(lead);
    const contactSource = read(contact);
    for (const source of [leadSource, contactSource]) {
      expect(source).toContain('<FormDialogHeader');
      expect(read(shared)).toContain('className="ds-type-body text-muted-foreground"');
      expect(read('src/design-system/tokens.css')).toContain('--ds-type-body-leading: 1.5;');
      expect(source).not.toContain('text-metadata-ui font-black uppercase tracking-[0.2em] mt-2');
    }
    const css = read('src/design-system/tokens.css');
    expect(css).toContain('.ds-form-dialog-header {');
    expect(css).toContain('flex-direction: column;');
    expect(css).toMatch(/\.ds-form-dialog-title-group\s*\{[^}]*flex:\s*0 0 auto;[^}]*min-width:\s*0;/);
    expect(css).toMatch(/\.ds-form-dialog-title-group\s*\{[^}]*background:\s*var\(--surface-subtle\);/);
    expect(css).toContain('.ds-form-dialog-header-action { align-self: flex-start; }');
    expect(css).not.toMatch(/\.ds-form-dialog-header\s*\{[^}]*flex-direction:\s*row/);
    expect(read('test/e2e/run-authenticated-smoke.mjs')).toContain('headerRowsSeparated');
    expect(contactSource).toContain('w-full sm:w-auto');
  });

  it('login uses solid footer without overlapping decorative blur effects', () => {
    const s = read('src/app/login/page.tsx');
    expect(s).not.toContain('blur-[120px]');
    expect(s).toContain('relative z-10 mt-12 bg-background');
    const qa = read('test/e2e/run-authenticated-smoke.mjs');
    expect(qa).toContain('await page.waitForTimeout(450)');
    expect(qa).toContain('const modalAudit = await runAxe(page, source)');
  });

  it('labels product fields and exposes keyboard-operable icon selection', () => {
    const s = read(product);
    for (const key of ['name', 'sku', 'category', 'subcategory', 'brand', 'description', 'show-sku']) {
      expect(s).toContain(idMarker('htmlFor', key));
      expect(s).toContain(idMarker('id', key));
    }
    expect(s).toContain('aria-pressed={formData.icon === opt.value}');
    expect(s).toContain('aria-label={opt.label}');
  });

  it('centralizes real form geometry rather than creating route-local values', () => {
    const css = read('src/design-system/tokens.css');
    expect(css).toContain('--ds-form-dialog-max-height: 90dvh;');
    expect(css).toContain('--ds-form-dialog-gutter: 1.5rem;');
  });
});
