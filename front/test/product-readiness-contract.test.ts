import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const frontDir = resolve(__dirname, '..');
const repoRoot = resolve(__dirname, '../..');
const source = (path: string) =>
    readFileSync(/^(?:front|back|test\/e2e|\.github|docs)\//.test(path) ? resolve(repoRoot, path) : resolve(frontDir, path), 'utf8');
describe('Complementary product readiness contract', () => {
    it('uses real versioned RPC bodies only on isolated local QA and retains service-only ACL', () => {
        const setup = source('test/e2e/local-qa/bootstrap-product-journeys.mjs');
        for (const name of ['get_deal_room_by_token','get_proposal_by_public_token','get_next_proposal_number']) expect(setup).toContain(name);
        expect(setup).toContain("http://127.0.0.1:54321");
        expect(setup).toContain('FROM PUBLIC, anon, authenticated');
        expect(setup).toContain('TO service_role');
        expect(setup).toContain("text.slice(start, end + 3)");
    });
    it('handles public route parameters and nullable room data', () => {
        expect(source('src/app/portal/[id]/page.tsx')).toContain('await params');
        const portal=source('src/components/portal/DealRoomPortal.tsx');
        expect(portal).toContain('Array.isArray(deal.products)');
        expect(portal).toContain("deal.owner ||");
    });
    it('renders the current editor data format while keeping legacy fallback', () => {
        const page=source('src/app/proposals/public/[token]/page.tsx');
        expect(page).toContain('proposal.content.activeSections');
        expect(page).toContain('sectionOrder');
        expect(page).toContain('ProposalCustomNotesPage');
        expect(source('src/app/api/proposals/public/[token]/route.ts')).toContain('data.content_json ?? data.content');
        expect(source('back/src/services/ProposalService.ts')).toContain('p.content_json ?? p.content');
        expect(source('src/components/proposals/editor/ProposalEditorClient.tsx')).toContain('flex-col xl:flex-row');
    });
    it('keeps the old gates and fails closed on the added real browser checks', () => {
        const workflow=source('.github/workflows/crm-b4-local-authenticated.yml');
        expect(workflow).toContain('node test/e2e/run-authenticated-smoke.mjs');
        expect(workflow).toContain('node test/e2e/run-product-journeys.mjs || status=1');
        const runner=source('test/e2e/run-product-journeys.mjs');
        expect(runner).toContain('CROSS_TENANT_UNEXPECTED_WRITE');
        expect(runner).toContain('DRAFT_REOPEN_CONTENT');
        expect(runner).toContain('ORDER_AMOUNT_CHANGED');
        expect(runner).toContain('PRODUCT_QA_AXE_FINDINGS');
        expect(runner).not.toContain('route.fulfill(');
    });
    it('requires versioned pipeline and exact product evidence instead of a green skipped journey', () => {
        const workflow=source('.github/workflows/crm-b4-local-authenticated.yml');
        const migration='supabase/migrations/20261201170512_crm_pipeline_configuration.sql';
        const gate=workflow.match(/if \[\[ -f "\$GITHUB_WORKSPACE\/(?:back\/)?supabase\/migrations\/20261201170512_crm_pipeline_configuration\.sql"([\s\S]*?)\n          fi/)?.[1] || '';
        expect(gate).toContain('codex/internal-crm-pipeline-operations-20261201');
        expect(gate).toContain('node test/e2e/run-product-journeys.mjs || status=1');
        expect(workflow).toContain('Require exact candidate product journey evidence');
        expect(workflow).toMatch(/node (?:front\/)?scripts\/verify-product-qa-evidence\.mjs/);
        expect(workflow).not.toContain('supabase migration new crm_pipeline_configuration');
        expect(source('back/scripts/verify_crm_commercial_transactions_pg.py')).toContain(migration);
        expect(source('back/' + migration)).toContain('CRM_PIPELINE_DIRECT_WRITE_GRANT_REMAINS');
    });
    it('matches the administrative audit insert to the hosted fixture and requires persisted audit receipts', () => {
        const fixture=source('docs/ui/QA_SUPABASE_COMMERCIAL_SCHEMA.sql').split('CREATE TABLE public.audit_logs (')[1].split(');')[0];
        for(const column of ['user_name text NOT NULL','action text NOT NULL','details text','category text','organization_id uuid']) expect(fixture).toContain(column);
        const audit=source('back/src/lib/admin-audit.ts');
        expect(audit).toContain("action: 'admin.' + event + '.authorized_attempt'");
        expect(audit).toContain('if (error) throw');
        const runner=source('test/e2e/run-product-journeys.mjs');
        expect(runner).toContain('PIPELINE_AUDIT_RECEIPT');
        expect(runner).toContain('PIPELINE_SAVE_CONFIRMATION');
        expect(runner).toContain('journey-pipeline-failure');
        expect(source('docs/ui/QA_SUPABASE_COMMERCIAL_SCHEMA.sql')).toContain('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated');
    });
    it('preserves contrast and accessible real order actions in complementary pages', () => {
        expect(source('src/app/(dashboard)/sales/tabs/OrdersTab.tsx')).toContain('label={`Ações do pedido ${order.deal?.title || order.id}`}');
        const editor = source('src/components/proposals/editor/ProposalEditorClient.tsx');
        const primaryButton = editor.match(/<Button\s+variant="default"\s+size="sm"\s+onClick=\{handleGenerate\}[^>]*>/)?.[0];
        expect(primaryButton).toBeDefined();
        expect(primaryButton).not.toContain('className=');
        expect(source('src/components/ui/button.tsx')).toContain('bg-primary text-primary-foreground shadow-control-ui');
        expect(editor).not.toContain("!section.enabled ? 'opacity-40'");
        expect(source('src/app/proposals/public/[token]/page.tsx')).toContain("viewed: { label: 'Visualizada', color: 'bg-info-subtle text-foreground' }");
        const portal = source('src/components/portal/DealRoomPortal.tsx');
        expect(portal).toContain('<AvatarFallback');
        expect(portal).not.toContain('href="#"');
        const runner=source('test/e2e/run-product-journeys.mjs');
        expect(runner).toContain('DEAL_FORM_INVALID');
        expect(runner).toContain('DEAL_FORM_VALUES');
        expect(runner).toContain('CRM_PRODUCT_QA_AXE_DETAIL=');
        expect(runner).toContain('EDITOR_PRIMARY_TOKEN_PAIR');
        expect(runner).toContain('actual.color === expected.color');
        expect(runner).toContain('actual.backgroundColor === expected.backgroundColor');
    });
    it('does not certify or automatically export the environment-bound original', () => {
        const audit=source('scripts/audit-reusable-base.mjs');
        expect(audit).toContain('NOT_AUTHORIZED_AND_NOT_CREATED');
        expect(audit).toContain('BLOCKED_FOR_DIRECT_CLONE');
        expect(audit).toContain('environmentVariableNames');
    });
});
