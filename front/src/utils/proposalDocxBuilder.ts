import {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    PageNumber,
    Paragraph,
    Table,
    TableCell,
    TableRow,
    TextRun,
    VerticalAlign,
    WidthType,
} from 'docx';
import {
    DOCX_COLORS,
    isDocxSectionActive,
    type DocxAssets,
    type DocxProposalInput,
    type DocxSectionChild,
} from './docx/docxTypesAndStyles';
import {
    buildCoverSection,
    buildCustomNotesSection,
    buildHardwareSection,
    buildOverviewSection,
    buildSoftwareSection,
} from './docx/docxCoverAndContentSections';
import { buildInvestmentSection } from './docx/docxInvestmentSection';

export type { DocxAssets, DocxProposalInput };

function buildDocumentHeader(): Header {
    return new Header({
        children: [
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                    top: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    left: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    right: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    insideVertical: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    bottom: { style: BorderStyle.SINGLE, size: 12, color: DOCX_COLORS.border },
                },
                rows: [
                    new TableRow({
                        children: [
                            new TableCell({
                                children: [
                                    new Paragraph({
                                        children: [new TextRun({ text: 'INFODIVE IT SOLUTIONS', bold: true, size: 18, color: DOCX_COLORS.primary })],
                                    }),
                                ],
                                verticalAlign: VerticalAlign.CENTER,
                            }),
                            new TableCell({
                                children: [
                                    new Paragraph({
                                        alignment: AlignmentType.RIGHT,
                                        children: [new TextRun({ text: 'CONFIDENCIAL', size: 18, color: DOCX_COLORS.slateLight })],
                                    }),
                                ],
                                verticalAlign: VerticalAlign.CENTER,
                            }),
                        ],
                    }),
                ],
            }),
        ],
    });
}

function buildDocumentFooter(): Footer {
    return new Footer({
        children: [
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                borders: {
                    bottom: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    left: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    right: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    insideVertical: { style: BorderStyle.NONE, size: 0, color: DOCX_COLORS.white },
                    top: { style: BorderStyle.SINGLE, size: 12, color: DOCX_COLORS.border },
                },
                rows: [
                    new TableRow({
                        children: [
                            new TableCell({
                                children: [
                                    new Paragraph({
                                        children: [new TextRun({ text: 'Infodive - Inteligência para o seu negócio', size: 18, color: DOCX_COLORS.slateLight })],
                                    }),
                                ],
                                verticalAlign: VerticalAlign.CENTER,
                            }),
                            new TableCell({
                                children: [
                                    new Paragraph({
                                        alignment: AlignmentType.RIGHT,
                                        children: [
                                            new TextRun({ text: 'Página ', size: 18, color: DOCX_COLORS.slateLight }),
                                            new TextRun({ children: [PageNumber.CURRENT], size: 18, color: DOCX_COLORS.accent, bold: true }),
                                        ],
                                    }),
                                ],
                                verticalAlign: VerticalAlign.CENTER,
                            }),
                        ],
                    }),
                ],
            }),
        ],
    });
}

export function buildProposalDocxDocument(
    proposal: DocxProposalInput,
    assets: DocxAssets,
): Document {
    const content = proposal.content ?? {};
    const editableTexts = content.editableTexts ?? {};
    const config = content.config ?? {};
    const aiSummary = content.aiSummary;
    const objectives = content.objectives ?? [];
    const simplifiedProductNames = content.simplifiedProductNames ?? {};
    const activeSections = content.activeSections ?? [];
    const products = proposal.products_json ?? [];

    const children: DocxSectionChild[] = [];

    if (isDocxSectionActive('cover', activeSections, config)) {
        children.push(...buildCoverSection(proposal, editableTexts, assets));
    }
    if (isDocxSectionActive('overview', activeSections, config)) {
        children.push(...buildOverviewSection(aiSummary, objectives));
    }
    if (isDocxSectionActive('hardware', activeSections, config)) {
        children.push(...buildHardwareSection(products, simplifiedProductNames));
    }
    if (isDocxSectionActive('software', activeSections, config)) {
        children.push(...buildSoftwareSection(products, simplifiedProductNames));
    }
    if (isDocxSectionActive('investment', activeSections, config)) {
        children.push(...buildInvestmentSection(products, config, simplifiedProductNames));
    }
    if (isDocxSectionActive('custom_notes', activeSections, config)) {
        children.push(...buildCustomNotesSection(editableTexts));
    }

    return new Document({
        title: proposal.title,
        creator: 'Infodive Sales Engine',
        description: 'Proposta Comercial',
        styles: {
            default: {
                heading1: {
                    run: { size: 32, bold: true, color: DOCX_COLORS.primary, font: 'Arial' },
                    paragraph: { spacing: { before: 400, after: 200 } },
                },
                heading2: {
                    run: { size: 28, bold: true, color: DOCX_COLORS.accent, font: 'Arial' },
                    paragraph: { spacing: { before: 300, after: 150 } },
                },
                document: {
                    run: { size: 22, color: DOCX_COLORS.text, font: 'Arial' },
                    paragraph: { spacing: { line: 360, before: 100, after: 100 } },
                },
            },
        },
        sections: [
            {
                properties: {
                    page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } },
                },
                headers: { default: buildDocumentHeader() },
                footers: { default: buildDocumentFooter() },
                children,
            },
        ],
    });
}

export function buildProposalDocxFilename(proposal: DocxProposalInput): string {
    const slug = (proposal.company_name || proposal.title).replace(/[^a-zA-Z0-9]/g, '-');
    return `Proposta-Infodive-${slug}.docx`;
}
