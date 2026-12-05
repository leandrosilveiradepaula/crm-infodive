import {
    BorderStyle,
    HeadingLevel,
    Paragraph,
    Table,
    TextRun,
    type ITableBordersOptions,
} from 'docx';
import type { DealProduct } from '@/types/deal';
import type { BillingOverride, EditableTexts, ObjectiveItem } from '@/hooks/useProposalEditorState';

export const DOCX_COLORS = {
    primary: '1E3A5F',
    accent: 'E31837',
    text: '334155',
    light: 'F8FAFC',
    border: 'E2E8F0',
    slateDark: '1E293B',
    slateMuted: '64748B',
    slateBody: '475569',
    slateLight: '94A3B8',
    white: 'FFFFFF',
} as const;

export type DocxSectionChild = Paragraph | Table;

export interface DocxProposalProduct extends DealProduct {
    is_visible_on_proposal?: boolean;
    distributor_name?: string | null;
}

export interface DocxProposalConfig {
    includeCover?: boolean;
    includeOverview?: boolean;
    includeHardware?: boolean;
    includeSoftware?: boolean;
    includeInvestment?: boolean;
    showBillingInfo?: boolean;
    isPriceStudy?: boolean;
    clientLogo?: string;
    billingOverrides?: Record<string, BillingOverride>;
    [key: string]: unknown;
}

export interface DocxProposalContent {
    editableTexts?: Partial<EditableTexts>;
    config?: DocxProposalConfig;
    aiSummary?: string;
    objectives?: ObjectiveItem[];
    simplifiedProductNames?: Record<string, string>;
    activeSections?: string[];
    [key: string]: unknown;
}

export interface DocxProposalInput {
    id?: string;
    title: string;
    number?: string;
    company_name?: string;
    createdAt?: string;
    products_json?: DocxProposalProduct[];
    content?: DocxProposalContent;
}

export interface DocxAssets {
    logoBuffer: Uint8Array | null;
    dataCenterBuffer: Uint8Array | null;
    clientLogoBuffer: Uint8Array | null;
}

export interface DocxTechDetailItem {
    label?: string;
    grid_label?: string | null;
    description?: string;
    value?: string;
}

export const NO_BORDERS: ITableBordersOptions = {
    top: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
    bottom: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
    left: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
    right: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
    insideHorizontal: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
};

export const DATA_TABLE_BORDERS: ITableBordersOptions = {
    top: { style: BorderStyle.SINGLE, size: 6, color: DOCX_COLORS.border },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: DOCX_COLORS.border },
    left: { style: BorderStyle.SINGLE, size: 6, color: DOCX_COLORS.border },
    right: { style: BorderStyle.SINGLE, size: 6, color: DOCX_COLORS.border },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: DOCX_COLORS.border },
    insideVertical: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
};

export function isDocxSectionActive(
    id: string,
    activeSections: string[],
    config: DocxProposalConfig,
): boolean {
    if (activeSections.length > 0) return activeSections.includes(id);
    if (id === 'cover') return config.includeCover !== false;
    if (id === 'overview') return config.includeOverview !== false;
    if (id === 'hardware') return config.includeHardware !== false;
    if (id === 'software') return config.includeSoftware !== false;
    if (id === 'investment') return config.includeInvestment !== false;
    return true;
}

export function createDocxSectionHeading(prefix: string, title: string): Paragraph {
    return new Paragraph({
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 400, after: 400 },
        children: [
            new TextRun({ text: prefix, color: DOCX_COLORS.accent, bold: true }),
            new TextRun({ text: title, color: DOCX_COLORS.primary, bold: true }),
        ],
    });
}
