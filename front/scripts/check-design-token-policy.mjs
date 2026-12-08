#!/usr/bin/env node
/**
 * Incremental guard: each changed UI file must not increase its count of local
 * visual decisions. The legacy baseline is the merge-base, not a frozen list.
 * Centralized values in src/design-system/tokens.css are not UI hardcodes.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const frontDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repoRoot = resolve(frontDir, '..');

export const policies = {
  'literal-palette': /\b(?:bg|text|border|ring|fill|stroke|from|via|to)-(?:blue|red|green|yellow|amber|emerald|rose|teal|cyan|sky|violet|purple|pink|indigo|orange|lime|slate|gray|zinc|neutral|stone)-(?:\d{2,3})(?:\/\d{1,3})?\b/g,
  'gradient-local': /\b(?:bg-gradient-to-|bg-linear-to-|bg-radial\b|bg-conic\b)|\b(?:linear|radial|conic)-gradient\s*\(/g,
  'literal-hex': /#[a-fA-F0-9]{6}(?:[a-fA-F0-9]{2})?\b/g,
  'font-size-local': /\btext-\[(?:\d+(?:\.\d+)?)(?:px|rem)\]/g,
  'font-scale-local': /\btext-(?:xs|sm|base|lg|xl|[2-9]xl)\b/g,
  'radius-local': /\brounded-(?:sm|md|lg|xl|[2-4]xl)\b/g,
  'shadow-local': /\bshadow-(?:sm|md|lg|xl|[2-3]xl)\b/g,
};

/**
 * Once migrated, these cross-family modules are strict: no palette literals,
 * private type scale, component radius/shadow, or hardcoded gradients may return.
 * Extending this list is a one-way migration; do not suppress an active violation.
 */
export const fullyMigratedModules = Object.freeze([
  'front/src/components/ai/AiAssistant.tsx',
  'front/src/components/pipeline/ai/DealDoctorFinal.tsx',
  'front/src/app/(dashboard)/dashboard/client-page.tsx',
  'front/src/components/pipeline/ViewDealModal.tsx',
  'front/src/components/ui/button.tsx',
  'front/src/components/ui/dialog.tsx',
  'front/src/components/ui/alert.tsx',
  'front/src/components/ui/avatar.tsx',
  'front/src/components/ui/badge.tsx',
  'front/src/components/ui/checkbox.tsx',
  'front/src/components/ui/label.tsx',
  'front/src/components/ui/sheet.tsx',
  'front/src/components/ui/tabs.tsx',
  'front/src/components/ui/textarea.tsx',
  'front/src/app/(dashboard)/settings/client-page.tsx',
  'front/src/components/ui/PremiumEmptyState.tsx',
  'front/src/app/portal/[id]/page.tsx',
  'front/src/app/proposals/public/[token]/page.tsx',
  'front/src/components/charts/AccessibleChart.tsx',
  'back/src/pdf/PdfCustomNotesPage.tsx',
  'front/src/components/layout/Header.tsx',
  'front/src/app/debug/page.tsx',
  'front/src/app/(dashboard)/activities/components/ActivityModal.tsx',
  'front/src/app/(dashboard)/integrations/client-page.tsx',
  'front/src/app/(dashboard)/reports/client-page.tsx',
  'front/src/app/login/page.tsx',
  'front/src/app/(dashboard)/service-desk/page.tsx',
  'front/src/components/automations/NewAutomationModal.tsx',
  'front/src/components/charts/ProductAnalysis.tsx',
  'front/src/components/charts/RevenueForecast.tsx',
  'front/src/components/charts/SalesPerformance.tsx',
  'front/src/components/contacts/SignatureParserModal.tsx',
  'front/src/components/contracts/ContractBuilder.tsx',
  'front/src/components/customers/CompanyParserModal.tsx',
  'front/src/components/customers/ImportCustomersModal.tsx',
  'front/src/components/leads/LeadConversionModal.tsx',
  'front/src/components/leads/LeadEnrichmentModal.tsx',
  'front/src/components/omnichannel/SmartTimeline.tsx',
  'front/src/components/pipeline/ai/AIEmailDrafter.tsx',
  'front/src/components/portal/DealRoomPortal.tsx',
  'front/src/components/products/ProductFormModal.tsx',
  'front/src/components/proposals/TemplateCard.tsx',
  'front/src/components/settings/PipelineSettings.tsx',
  'front/src/components/proposals/ProposalConfidentialityPage.tsx',
  'front/src/components/proposals/ProposalCoverPage.tsx',
  'front/src/components/proposals/ProposalCustomNotesPage.tsx',
  'front/src/components/proposals/ProposalDifferentialsPage.tsx',
  'front/src/components/proposals/ProposalHardwarePage.tsx',
  'front/src/components/proposals/ProposalInvestmentPage.tsx',
  'front/src/components/proposals/ProposalOverviewPage.tsx',
  'front/src/components/proposals/ProposalSoftwarePage.tsx',
  'front/src/components/settings/ArchiveUserModal.tsx',
  'front/src/components/settings/SecurityTab.tsx',
  'front/src/app/(dashboard)/inbox/page.tsx',
  'front/src/components/ui/dropdown-menu.tsx',
  'front/src/components/ui/select.tsx',
  'front/src/components/proposals/ConfigToggle.tsx',
  'front/src/components/proposals/ProposalProductsTable.tsx',
  'front/src/components/proposals/signature/SignatureModal.tsx',
  'front/src/components/proposals/signature/SignaturePad.tsx',
  'front/src/app/(dashboard)/error.tsx',
  'front/src/app/(dashboard)/customers/client-page.tsx',
  'front/src/components/dashboard/AiActionsWidget.tsx',
  'front/src/components/dashboard/FunnelWidget.tsx',
  'front/src/components/dashboard/HealthWidget.tsx',
  'front/src/components/dashboard/RecentDealsWidget.tsx',
  'front/src/components/dashboard/SalesChartWidget.tsx',
  'front/src/components/dashboard/StatsWidget.tsx',
  'front/src/components/dashboard/TasksWidget.tsx',
  'front/src/components/dashboard/TopPerformersWidget.tsx',
  'front/src/components/products/ProductCard.tsx',
  'front/src/components/products/ProductsTable.tsx',
  'front/src/components/email/EmailList.tsx',
  'front/src/components/email/EmailSidebar.tsx',
  'front/src/components/layout/CommandBar.tsx',
  'front/src/components/handover/TechnicalHandoverModal.tsx',
  'front/src/components/charts/ConversionFunnel.tsx',
  'front/src/components/charts/LossReasonChart.tsx',
  'front/src/components/activities/AiSuggestionsPanel.tsx',
  'front/src/components/integrations/IntegrationKeys.tsx',
  'front/src/components/integrations/IntegrationWebhooks.tsx',
  'front/src/components/customers/CustomerFormModal.tsx',
  'front/src/components/customers/ViewAccountModal.tsx',
  'front/src/components/customers/CustomerAssetModal.tsx',
  'front/src/components/customers/CustomerBranchesSection.tsx',
  'front/src/components/customers/CustomerContactsSection.tsx',
  'front/src/components/customers/PostSalesTab.tsx',
  'front/src/components/customers/ServiceContractModal.tsx',
  'front/src/components/customers/CustomersTable.tsx',
  'front/src/components/customers/CustomerCard.tsx',
  'front/src/components/contacts/ContactCard.tsx',
  'front/src/components/contacts/ContactsTable.tsx',
  'front/src/components/leads/LeadCard.tsx',
  'front/src/components/leads/LeadsTable.tsx',
  'front/src/components/email/ComposeEmailModal.tsx',
  'front/src/components/email/ContactSuggestionsWidget.tsx',
  'front/src/components/email/EmailClient.tsx',
  'front/src/components/email/EmailDetail.tsx',
  'front/src/components/sales/SalesOrderDetails.tsx',
  'front/src/app/(dashboard)/sales/SalesList.tsx',
  'front/src/app/(dashboard)/sales/tabs/CommissionsTab.tsx',
  'front/src/app/(dashboard)/products/client-page.tsx',
  'front/src/components/proposals/editor/ProposalEditorClient.tsx',
  'front/src/components/pipeline/ProductSearch.tsx',
  'front/src/components/pipeline/DealProductsTab.tsx',
  'front/src/components/pipeline/ImportDealProductsModal.tsx',
  'front/src/components/pipeline/TechnicalDetailsEditor.tsx',
  'front/src/components/pipeline/DealProductMapper.tsx',
  'front/src/components/pipeline/product-row/ProductRowHeader.tsx',
  'front/src/components/proposals/ProposalVersionHistory.tsx',
  'front/src/components/proposals/ProposalTemplateSelector.tsx',
  'front/src/components/proposals/ProposalsTab.tsx',
  'front/src/components/proposals/ProposalRow.tsx',
  'front/src/components/proposals/editor/ClientLogoUpload.tsx',
  'front/src/components/settings/UsersSettings.tsx',
  'front/src/components/settings/AuditLogTab.tsx',
  'front/src/components/settings/ProfileSettings.tsx',
  'front/src/components/settings/InviteUserModal.tsx',
  'front/src/components/settings/EditUserModal.tsx',
  'front/src/components/settings/RoleSelect.tsx',
  'front/src/app/(dashboard)/activities/client-page.tsx',
  'front/src/app/(dashboard)/activities/components/CalendarView.tsx',
  'front/src/components/automations/HistorySheet.tsx',
  'front/src/components/contracts/ContractViewer.tsx',
  'front/src/components/contracts/SignatureModal.tsx',
  'front/src/app/(dashboard)/service-desk/service-desk-client.tsx',
  'front/src/app/(dashboard)/contracts/client-page.tsx',
  'front/src/app/(dashboard)/service-desk/knowledge/knowledge-client.tsx',
  'front/src/components/pipeline/product-row/ProductFinancialDetails.tsx',
  'front/src/app/(dashboard)/sales/tabs/DashboardTab.tsx',
  'front/src/components/goals/tabs/PlanningTab.tsx',
  'front/src/components/pipeline/WonDealWizard.tsx',
  'front/src/app/(dashboard)/sales/tabs/OrdersTab.tsx',
  'front/src/app/(dashboard)/sales/tabs/InstallmentsTab.tsx',
  'front/src/app/(dashboard)/automations/client-page.tsx',
  'front/src/components/pipeline/ProductDetailsTable.tsx',
  'front/src/components/proposals/ViewProposalModal.tsx',
  'front/src/components/shared/DocumentsTab.tsx',
  'front/src/components/goals/FinancialSummaryCard.tsx',
  'front/src/components/goals/tabs/GoalsTab.tsx',
  'front/src/components/goals/tabs/CommissionsTab.tsx',
  'front/src/components/goals/DistributionModal.tsx',
  'front/src/components/goals/CommissionSimulator.tsx',
  'front/src/components/goals/EnhancedProgressBar.tsx',
  'front/src/components/goals/GoalInput.tsx',
  'front/src/components/goals/PerformanceBadge.tsx',
  'front/src/components/goals/ProfitabilityChart.tsx',
  'front/src/components/goals/SeasonalityChart.tsx',
  'front/src/components/goals/StatsCard.tsx',
  'front/src/components/goals/tabs/CampaignsTab.tsx',
  'front/src/components/goals/tabs/StatementTab.tsx',
  'front/src/app/(dashboard)/pipeline/client-page.tsx',
  'front/src/components/pipeline/DealFormModal.tsx',
  'front/src/components/pipeline/tabs/PartnersTab.tsx',
  'front/src/components/pipeline/tabs/StakeholdersTab.tsx',
  'front/src/components/pipeline/LostDealModal.tsx',
  'front/src/components/pipeline/CommissionWidget.tsx',
  'front/src/components/goals/planning/PlanningChartsCard.tsx',
  'front/src/components/goals/planning/PlanningCostsAccordion.tsx',
  'front/src/components/goals/planning/PlanningGoalsAccordion.tsx',
  'front/src/components/goals/planning/PlanningScenarioToolbar.tsx',
  'front/src/components/goals/planning/PlanningScenariosModal.tsx',
  'front/src/components/goals/planning/PlanningStaffAccordion.tsx',
  'front/src/components/sales/InvoiceUploadModal.tsx',
  'front/src/components/sales/OrderExpandedDetails.tsx',
  'front/src/components/sales/SalesInsightsRow.tsx',
  'front/src/components/sales/SalesRiskAlertsPanel.tsx',
  'front/src/components/sales/SalesSecondaryCharts.tsx',
  'front/src/app/(dashboard)/activities/components/ActivityMetadataBadges.tsx',
  'front/src/components/automations/AutomationActionChips.tsx',
  'front/src/components/automations/AutomationActionsMenuContent.tsx',
  'front/src/components/automations/AutomationCategoryIcon.tsx',
  'front/src/components/automations/AutomationRecipeCard.tsx',
  'front/src/components/customers/CustomerFormSelect.tsx',
  'front/src/components/pipeline/DealCatalogProductBanner.tsx',
  'front/src/components/pipeline/DealFinancialControls.tsx',
  'front/src/components/pipeline/DealProductsFooter.tsx',
  'front/src/components/pipeline/DealSubModals.tsx',
  'front/src/components/pipeline/ImportProductsSteps.tsx',
  'front/src/components/pipeline/ProductBundleEditor.tsx',
  'front/src/components/pipeline/product-row/ProductPricingColumn.tsx',
  'front/src/components/pipeline/product-row/ProductRegistrationColumn.tsx',
  'front/src/components/pipeline/product-row/ProductSourcingColumn.tsx',
  'front/src/components/pipeline/won-deal/StepEvidenceUpload.tsx',
  'front/src/components/pipeline/won-deal/StepOrderReview.tsx',
  'front/src/components/pipeline/won-deal/StepOrderSuccess.tsx',
  'front/src/components/pipeline/won-deal/StepSummary.tsx',
  'front/src/components/proposals/ProposalExportHiddenPages.tsx',
  'front/src/components/proposals/ViewProposalActionsTab.tsx',
  'front/src/components/proposals/editor/ProposalPreviewPane.tsx',
  'front/src/components/proposals/editor/ProposalSectionEditor.tsx',
  'front/src/components/proposals/editor/SortableSectionItem.tsx',
  'front/src/components/ui/row-actions-menu.tsx',
  'front/src/components/layout/DirectoryMobileDetails.tsx',
  'front/src/components/layout/WorkspaceComposition.tsx',
  'front/src/components/layout/DetailDialogComposition.tsx',
  'front/src/components/layout/FormDialogComposition.tsx',
]);

export function countViolations(source) {
  return Object.fromEntries(Object.entries(policies).map(([name, pattern]) => {
    const rx = new RegExp(pattern.source, pattern.flags);
    return [name, [...source.matchAll(rx)].length];
  }));
}

/** Same complete source scope as the historical migration inventory, without exemptions. */
export function listVisualSourceFiles(roots = ['front/src/app', 'front/src/components', 'back/src/pdf']) {
  function walk(folder) {
    return readdirSync(folder, { withFileTypes: true }).flatMap(item => {
      const path = join(folder, item.name);
      if (item.isDirectory()) return walk(path);
      return item.isFile() && /\.(tsx?|jsx?|css)$/.test(item.name) ? [path] : [];
    });
  }
  return roots
    .map(root => resolve(repoRoot, root))
    .flatMap(walk)
    .map(path => relative(repoRoot, path).split(sep).join('/'))
    .sort();
}

export function inspectVisualSourceDebt(roots) {
  return listVisualSourceFiles(roots).flatMap(file => {
    const counts = countViolations(readFileSync(resolve(repoRoot, file), 'utf8'));
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return total ? [{ file, counts, total }] : [];
  });
}

/** Operational typography is independent of the fixed-layout commercial documents.
 * The original global visual guard still applies to document renderers.
 */
/** Count competing explicit semantic roles and local type overrides within
 * static class fragments. Browser probes additionally check composed classes. */
export function countSemanticTypographyOverrides(source) {
  const role = /^ds-type-(?:page-title|section-title|body|label|table(?:-heading)?|metadata(?:-emphasis)?|control|record|badge|metric|emphasis)$/;
  const weight = /^(?:[a-z]+:)*font-(?:normal|medium|semibold|bold|black|extrabold|\[var\(--ds-type-[a-z-]+-weight\)\])$/;
  const leading = /^(?:[a-z]+:)*leading-(?:none|tight|snug|normal|relaxed|loose|\[[^\]]+\])$/;
  const size = /^(?:[a-z]+:)*text-(?:page-title|section-title|body-ui|label-ui|table-ui|metadata-ui|control-ui|metric-ui)$/;
  return source.split(/[\r\n"'\x60]+|\$\{/).reduce((count, fragment) => {
    const tokens = fragment.trim().split(/\s+/);
    const roles = tokens.filter(token => role.test(token));
    return count + Number(roles.length > 1 || (roles.length === 1 && tokens.some(token => weight.test(token) || leading.test(token) || size.test(token))));
  }, 0);
}

export function countOperationalTypographyViolations(file, source) {
  if (/^(?:back\/)?src\/pdf\//.test(file)) return {};
  if (/^(?:front\/)?src\/components\/proposals\/(?:pdf\/|Proposal(?:Confidentiality|Content|Cover|CustomNotes|Differentials|Hardware|Investment|Overview|Software)Page\.tsx$|Proposal(?:HardwareProduct|InvestmentComponents|SoftwareComponents)\.tsx$)/.test(file)) return {};
  const rules = {
    'type-heavy-local': /(?<![\w-])(?:font-black|font-extrabold)(?=$|[\s"'\x60])/g,
    'type-case-local': /(?<![\w-])uppercase(?=$|[\s"'\x60])/g,
    'type-tracking-local': /(?<![\w-])tracking-(?:widest|wider|wide|tight|tighter|\[[^\]\r\n]+\])(?=$|[\s"'\x60])/g,
    'type-leading-local': /(?<![\w-])leading-none(?=$|[\s"'\x60])/g,
    'type-inline-case': /text-transform\s*:\s*uppercase\b/g,
  };
  return {
    ...Object.fromEntries(Object.entries(rules).map(([rule, rx]) => [rule, [...source.matchAll(rx)].length])),
    'type-role-override': countSemanticTypographyOverrides(source),
  };
}
export function inspectOperationalTypographyDebt(roots) {
  return listVisualSourceFiles(roots).flatMap(file => {
    const counts = countOperationalTypographyViolations(file, readFileSync(resolve(repoRoot, file), 'utf8'));
    const total = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return total ? [{ file, counts, total }] : [];
  });
}

const SPECIAL_INPUT_TYPES = new Set(['checkbox', 'radio', 'hidden', 'range', 'color', 'file']);
const FORM_CONTROL_TAGS = new Set(['input', 'textarea', 'select', 'NativeSelect']);
const TYPE_ROLE_RX = /\bds-type-(?:page-title|section-title|body|label|table(?:-heading)?|metadata(?:-emphasis)?|control|record|badge|metric|emphasis)\b/g;

export function findOperationalFormTypographyIssues(file, source) {
  const normalizedFile = file.replaceAll('\\', '/');
  const sourceFile = ts.createSourceFile(normalizedFile, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const findings = [];
  function visit(node) {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(sourceFile);
      if (FORM_CONTROL_TAGS.has(tag)) {
        const attr = name =>
          node.attributes.properties.find(a => ts.isJsxAttribute(a) && a.name.getText(sourceFile) === name)?.initializer;
        const type = attr('type');
        if (!(tag === 'input' && type && ts.isStringLiteral(type) && SPECIAL_INPUT_TYPES.has(type.text))) {
          const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
          const location = normalizedFile + ':' + line;
          const classes = attr('className')?.getText(sourceFile) ?? '';
          const roles = classes.match(TYPE_ROLE_RX) ?? [];
          if (roles.length !== 1 || roles[0] !== 'ds-type-control') {
            findings.push(location + ' invalid control role: ' + roles.join(','));
          }
          if (tag === 'select') {
            if (/\bappearance-none\b/.test(classes)) {
              findings.push(location + ' use the central select indicator contract');
            }
            if (
              normalizedFile !== 'front/src/components/ui/native-select.tsx' &&
              normalizedFile !== 'src/components/ui/native-select.tsx' &&
              !classes.includes('ds-select-external-indicator')
            ) {
              findings.push(location + ' native select without shared frame or external indicator');
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(sourceFile);
  return findings;
}

export function inspectOperationalFormTypographyDebt(roots = ['front/src/app', 'front/src/components']) {
  return listVisualSourceFiles(roots)
    .filter(file => file.endsWith('.tsx'))
    .flatMap(file => {
      const issues = findOperationalFormTypographyIssues(file, readFileSync(resolve(repoRoot, file), 'utf8'));
      return issues.length ? [{ file, issues }] : [];
    });
}

export function compareCounts(before, after) {
  const oldCounts = countViolations(before), newCounts = countViolations(after);
  return Object.keys(policies)
    .map(rule => ({ rule, previous: oldCounts[rule], current: newCounts[rule] }))
    .filter(row => row.current > row.previous);
}

function git(...args) {
  return execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function scoped(path) {
  return /^front\/src\/(?:app\/(?:\(dashboard\)\/|globals\.css$|layout\.tsx$)|components\/)/.test(path)
    && /\.(?:tsx?|jsx?|css)$/.test(path);
}

function main() {
  let base = process.argv[2];
  if (!base) {
    try { base = git('merge-base', 'origin/main', 'HEAD'); }
    catch {
      console.error('Missing base commit. Fetch origin/main or supply BASE_SHA.');
      process.exitCode = 2;
      return;
    }
  }
  const files = git('diff', '--name-only', '--diff-filter=ACMR', base, 'HEAD', '--', 'front/src/app', 'front/src/components')
    .split('\n').filter(Boolean).filter(scoped).filter(file => existsSync(resolve(repoRoot, file)));
  const failures = [];
  for (const path of files) {
    let before = '';
    try { before = git('show', base + ':' + path); }
    catch {
      try { before = git('show', base + ':' + path.replace(/^front\//, '')); }
      catch { /* New file: zero baseline. */ }
    }
    const after = readFileSync(resolve(repoRoot, path), 'utf8');
    for (const regression of compareCounts(before, after)) failures.push({ file: path, ...regression });
  }
  for (const file of fullyMigratedModules) {
    const counts = countViolations(readFileSync(resolve(repoRoot, file), 'utf8'));
    for (const [rule, current] of Object.entries(counts)) {
      if (current > 0) failures.push({ file, rule, previous: 0, current });
    }
  }
  // Graduation gate: no remaining categorized debt in ANY inventoried source,
  // including login, public pages, old debug routes and document renderers.
  // Do not add ignore patterns or exceptions merely to make the gate pass.
  const globalDebt = inspectVisualSourceDebt();
  const totalDebt = globalDebt.reduce((sum, row) => sum + row.total, 0);
  console.log('DESIGN_SYSTEM_GLOBAL: ' + totalDebt + ' local decisions across ' + globalDebt.length + ' files (required: 0)');
  for (const { file, counts } of globalDebt) {
    for (const [rule, current] of Object.entries(counts)) {
      if (current > 0 && !failures.some(issue => issue.file === file && issue.rule === rule)) {
        failures.push({ file, rule, previous: 0, current });
      }
    }
  }
  const typographyDebt = inspectOperationalTypographyDebt();
  console.log('DESIGN_SYSTEM_TYPOGRAPHY: ' + typographyDebt.reduce((sum, row) => sum + row.total, 0) + ' local typography decisions (required: 0)');
  for (const { file, counts } of typographyDebt) {
    for (const [rule, current] of Object.entries(counts)) if (current > 0) failures.push({ file, rule, previous: 0, current });
  }
  const formControlDebt = inspectOperationalFormTypographyDebt();
  const totalFormControlIssues = formControlDebt.reduce((sum, row) => sum + row.issues.length, 0);
  console.log('DESIGN_SYSTEM_FORM_CONTROLS: ' + totalFormControlIssues + ' form-control typography issue(s) (required: 0)');
  for (const { file, issues } of formControlDebt) {
    for (const detail of issues) {
      failures.push({ file, rule: 'form-control-typography (' + detail + ')', previous: 0, current: 1 });
    }
  }
  console.log('DESIGN_SYSTEM_STRICT: ' + fullyMigratedModules.length + ' locked migrated modules');
  console.log('DESIGN_SYSTEM_POLICY: ' + files.length + ' changed UI file(s), ' + failures.length + ' hardcode regression(s)');
  if (failures.length) {
    for (const issue of failures) {
      console.error(issue.file + ': ' + issue.rule + ': ' + issue.previous + ' -> ' + issue.current);
    }
    console.error('Use src/design-system/tokens.css and shared primitives. No new local visual values.');
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
