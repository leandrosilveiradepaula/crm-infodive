import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inspectVisualSourceDebt, fullyMigratedModules } from '../scripts/check-design-token-policy.mjs';
import { proposalDocumentBand, proposalDocumentPrimitives } from '../src/design-system/proposal-document-colors';
import { organizationBrandDefaults, dealRoomDefaultThemeColor, pipelineStageDefaultColor } from '../src/design-system/domain-visual-defaults';

const repoRoot = resolve(__dirname, '../..');

describe('DS12 final source graduation gate', () => {
  it('requires zero categorized local visual decisions across the full existing source inventory', () => {
    expect(inspectVisualSourceDebt()).toEqual([]);
  });
  it('protects every file from the final 180-decision inventory', () => {
    const newlyMigrated = [
  "front/src/components/pipeline/ai/DealDoctorFinal.tsx",
  "front/src/app/(dashboard)/dashboard/client-page.tsx",
  "front/src/components/pipeline/ViewDealModal.tsx",
  "front/src/components/ui/button.tsx",
  "front/src/components/ui/dialog.tsx",
  "front/src/components/ui/alert.tsx",
  "front/src/components/ui/avatar.tsx",
  "front/src/components/ui/badge.tsx",
  "front/src/components/ui/checkbox.tsx",
  "front/src/components/ui/label.tsx",
  "front/src/components/ui/sheet.tsx",
  "front/src/components/ui/tabs.tsx",
  "front/src/components/ui/textarea.tsx",
  "front/src/app/(dashboard)/settings/client-page.tsx",
  "front/src/components/ui/PremiumEmptyState.tsx",
  "front/src/app/portal/[id]/page.tsx",
  "front/src/app/proposals/public/[token]/page.tsx",
  "front/src/components/charts/AccessibleChart.tsx",
  "back/src/pdf/PdfCustomNotesPage.tsx",
  "front/src/components/layout/Header.tsx",
  "front/src/app/debug/page.tsx",
  "front/src/app/(dashboard)/activities/components/ActivityModal.tsx",
  "front/src/app/(dashboard)/integrations/client-page.tsx",
  "front/src/app/(dashboard)/reports/client-page.tsx",
  "front/src/app/login/page.tsx",
  "front/src/app/(dashboard)/service-desk/page.tsx",
  "front/src/components/automations/NewAutomationModal.tsx",
  "front/src/components/charts/ProductAnalysis.tsx",
  "front/src/components/charts/RevenueForecast.tsx",
  "front/src/components/charts/SalesPerformance.tsx",
  "front/src/components/contacts/SignatureParserModal.tsx",
  "front/src/components/contracts/ContractBuilder.tsx",
  "front/src/components/customers/CompanyParserModal.tsx",
  "front/src/components/customers/ImportCustomersModal.tsx",
  "front/src/components/leads/LeadConversionModal.tsx",
  "front/src/components/leads/LeadEnrichmentModal.tsx",
  "front/src/components/omnichannel/SmartTimeline.tsx",
  "front/src/components/pipeline/ai/AIEmailDrafter.tsx",
  "front/src/components/portal/DealRoomPortal.tsx",
  "front/src/components/products/ProductFormModal.tsx",
  "front/src/components/proposals/TemplateCard.tsx",
  "front/src/components/settings/PipelineSettings.tsx",
  "front/src/components/proposals/ProposalConfidentialityPage.tsx",
  "front/src/components/proposals/ProposalCoverPage.tsx",
  "front/src/components/proposals/ProposalCustomNotesPage.tsx",
  "front/src/components/proposals/ProposalDifferentialsPage.tsx",
  "front/src/components/proposals/ProposalHardwarePage.tsx",
  "front/src/components/proposals/ProposalInvestmentPage.tsx",
  "front/src/components/proposals/ProposalOverviewPage.tsx",
  "front/src/components/proposals/ProposalSoftwarePage.tsx",
  "front/src/components/settings/ArchiveUserModal.tsx",
  "front/src/components/settings/SecurityTab.tsx",
  "front/src/app/(dashboard)/inbox/page.tsx"
];
    for (const file of newlyMigrated) expect(fullyMigratedModules).toContain(file);
  });
  it('preserves editable domain color defaults and print-specific exact color/gradient values', () => {
    expect(organizationBrandDefaults).toEqual({ primary: '#3b82f6', secondary: '#1e293b' });
    expect(dealRoomDefaultThemeColor).toBe('#0f62fe');
    expect(pipelineStageDefaultColor).toBe('#888888');
    expect(proposalDocumentPrimitives.paperWhite).toBe('#ffffff');
    expect(proposalDocumentPrimitives.trueBlack).toBe('#000000');
    expect(proposalDocumentBand('#E31837', '#1e3a5f')).toBe('linear-gradient(90deg, #E31837 0%, #1e3a5f 100%)');
    const source = (file: string) => readFileSync(resolve(repoRoot, file), 'utf8');
    expect(source('front/src/components/proposals/ProposalCoverPage.tsx')).toContain('proposalDocumentBand(accentColor, primaryColor)');
    expect(source('back/src/pdf/PdfCustomNotesPage.tsx')).toContain('proposalDocumentPrimitives.slate700');
    expect(source('front/src/components/settings/PipelineSettings.tsx')).toContain('PIPELINE_STAGE_LABELS[id]');
    expect(source('front/src/components/settings/PipelineSettings.tsx')).toContain('savePipelineStages(order, snapshot.revision)');
  });
});
