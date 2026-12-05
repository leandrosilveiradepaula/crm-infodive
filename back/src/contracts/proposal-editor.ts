import type { Deal } from './deal';

export type SectionId =
    | 'cover'
    | 'confidentiality'
    | 'overview'
    | 'hardware'
    | 'software'
    | 'custom_notes'
    | 'investment'
    | 'differentials';

export interface SectionDef {
    id: SectionId;
    label: string;
    enabled: boolean;
}

export type TemplateType = 'executivo' | 'tecnico' | 'detalhado' | 'rapido';

export interface EditableTexts {
    proposalTitle: string;
    confidentialityText: string;
    differentials: Array<{ title: string; description: string; icon: string }>;
    priceStudyValidity: string;
    generalNotes: string;
    customNotesTitle: string;
    customNotesContent: string;
}

export interface BillingOverride {
    selectedCnpj: string;
    selectedBranchName: string;
    paymentTerms: string;
}

export interface EditorConfig {
    template: TemplateType;
    showBillingInfo: boolean;
    isPriceStudy: boolean;
    allowSignature: boolean;
    includeAISummary: boolean;
    clientLogo?: string;
    billingOverrides: Record<string, BillingOverride>;
    [key: string]: unknown;
}

export interface ObjectiveItem {
    number: string;
    title: string;
    description: string;
    icon?: string;
}

export interface ProposalEditorState {
    sections: SectionDef[];
    editableTexts: EditableTexts;
    config: EditorConfig;
    selectedSectionId: SectionId | null;
    aiSummary: string;
    objectives: ObjectiveItem[];
    simplifiedProductNames: Record<string, string>;
    softwareHighlights: Array<{ title: string; value: string }>;
    benefitTiles: Array<{ value: string; label: string }>;
    isGenerating: boolean;
}

export type EditorAction =
    | { type: 'TOGGLE_SECTION'; id: SectionId }
    | { type: 'REORDER_SECTIONS'; sections: SectionDef[] }
    | { type: 'UPDATE_TEXT'; key: keyof EditableTexts; value: EditableTexts[keyof EditableTexts] }
    | { type: 'UPDATE_DIFFERENTIAL'; index: number; field: 'title' | 'description' | 'icon'; value: string }
    | { type: 'UPDATE_CONFIG'; updates: Partial<EditorConfig> }
    | { type: 'SET_TEMPLATE'; template: TemplateType }
    | { type: 'SELECT_SECTION'; id: SectionId | null }
    | { type: 'SET_AI_DATA'; data: { summary?: string; objectives?: ObjectiveItem[]; simplifiedProductNames?: Record<string, string> } }
    | { type: 'SET_AI_SUMMARY'; summary: string }
    | { type: 'SET_SOFTWARE_HIGHLIGHTS'; highlights: Array<{ title: string; value: string }> }
    | { type: 'SET_BENEFIT_TILES'; tiles: Array<{ value: string; label: string }> }
    | { type: 'SET_GENERATING'; value: boolean }
    | { type: 'SET_ACTIVE_SECTIONS'; sections: SectionId[] }
    | { type: 'UPDATE_BILLING_OVERRIDE'; distributorId: string; override: Partial<BillingOverride> }
    | { type: 'INIT_BILLING_OVERRIDES'; overrides: Record<string, BillingOverride> }
    | { type: 'RESET'; deal: Deal };
