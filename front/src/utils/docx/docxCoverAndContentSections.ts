import {
    AlignmentType,
    BorderStyle,
    HeadingLevel,
    ImageRun,
    PageBreak,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    VerticalAlign,
    WidthType,
} from 'docx';
import { isHardware, isService, isSoftware, isSupport } from '@/utils/productClassification';
import type { EditableTexts, ObjectiveItem } from '@/hooks/useProposalEditorState';
import {
    createDocxSectionHeading,
    DATA_TABLE_BORDERS,
    DOCX_COLORS,
    NO_BORDERS,
    type DocxAssets,
    type DocxProposalInput,
    type DocxProposalProduct,
    type DocxSectionChild,
    type DocxTechDetailItem,
} from './docxTypesAndStyles';

function createCoverMetaRow(label: string, value: string, highlight = false): TableRow {
    return new TableRow({
        children: [
            new TableCell({
                width: { size: 30, type: WidthType.PERCENTAGE },
                children: [new Paragraph({ children: [new TextRun({ text: label, bold: true, color: DOCX_COLORS.slateDark, size: 22 })] })],
            }),
            new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                children: [
                    new Paragraph({
                        children: [
                            new TextRun({
                                text: value,
                                bold: highlight,
                                color: highlight ? DOCX_COLORS.accent : DOCX_COLORS.slateMuted,
                                size: 22,
                            }),
                        ],
                    }),
                ],
            }),
        ],
    });
}

export function buildCoverSection(
    proposal: DocxProposalInput,
    editableTexts: Partial<EditableTexts>,
    assets: DocxAssets,
): DocxSectionChild[] {
    const projectTitle = editableTexts.proposalTitle || proposal.title || '';
    const leftSideChildren: DocxSectionChild[] = [
        new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: assets.logoBuffer
                ? [new ImageRun({ data: new Uint8Array(assets.logoBuffer), transformation: { width: 160, height: 48 }, type: 'png' })]
                : [],
            spacing: { after: 1200 },
        }),
        new Paragraph({
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.LEFT,
            children: [
                new TextRun({
                    text: (projectTitle || 'Proposta de Solução de Infraestrutura e Licenciamento').toUpperCase(),
                    bold: true,
                    size: 56,
                    color: DOCX_COLORS.primary,
                    font: 'Arial',
                }),
            ],
            spacing: { after: 400 },
        }),
        new Paragraph({
            alignment: AlignmentType.LEFT,
            children: [
                new TextRun({
                    text: 'Infodive IT - Soluções Inteligentes',
                    size: 28,
                    color: DOCX_COLORS.accent,
                    bold: true,
                    font: 'Arial',
                }),
            ],
            spacing: { after: 2000 },
        }),
        new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: {
                ...NO_BORDERS,
                insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: DOCX_COLORS.border },
            },
            margins: { top: 200, bottom: 200 },
            rows: [
                createCoverMetaRow('Projeto', projectTitle),
                createCoverMetaRow('Cliente', proposal.company_name || 'Cliente'),
                createCoverMetaRow('Responsável', 'Infodive IT'),
                createCoverMetaRow('Data', new Date().toLocaleDateString('pt-BR')),
                ...(proposal.number ? [createCoverMetaRow('Nº Proposta', proposal.number, true)] : []),
            ],
        }),
    ];

    if (assets.clientLogoBuffer) {
        leftSideChildren.push(
            new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                    new ImageRun({
                        data: new Uint8Array(assets.clientLogoBuffer),
                        transformation: { width: 120, height: 120 },
                        type: 'png',
                    }),
                ],
                spacing: { before: 2000 },
            }),
        );
    }

    const coverLayoutTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: NO_BORDERS,
        rows: [
            new TableRow({
                children: [
                    new TableCell({
                        children: leftSideChildren,
                        width: { size: 65, type: WidthType.PERCENTAGE },
                        verticalAlign: VerticalAlign.CENTER,
                        margins: { right: 400 },
                    }),
                    new TableCell({
                        children: [
                            new Paragraph({
                                alignment: AlignmentType.RIGHT,
                                children: assets.dataCenterBuffer
                                    ? [
                                          new ImageRun({
                                              data: new Uint8Array(assets.dataCenterBuffer),
                                              transformation: { width: 320, height: 600 },
                                              type: 'jpg',
                                          }),
                                      ]
                                    : [],
                            }),
                        ],
                        width: { size: 35, type: WidthType.PERCENTAGE },
                        verticalAlign: VerticalAlign.CENTER,
                    }),
                ],
            }),
        ],
    });

    return [coverLayoutTable, new Paragraph({ children: [new PageBreak()] })];
}

export function buildOverviewSection(
    aiSummary: string | undefined,
    objectives: ObjectiveItem[],
): DocxSectionChild[] {
    const nodes: DocxSectionChild[] = [createDocxSectionHeading('01. ', 'Visão Geral do Projeto')];

    if (aiSummary) {
        nodes.push(
            new Paragraph({
                children: [new TextRun({ text: aiSummary, size: 22, color: DOCX_COLORS.text })],
                alignment: AlignmentType.JUSTIFIED,
                spacing: { after: 600, line: 360 },
            }),
        );
    }

    if (objectives.length > 0) {
        nodes.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 400, after: 300 },
                children: [new TextRun({ text: 'Objetivos Estratégicos', color: DOCX_COLORS.primary, bold: true, size: 28 })],
            }),
        );

        objectives.forEach((obj) => {
            nodes.push(
                new Paragraph({
                    spacing: { before: 200, after: 100 },
                    children: [
                        new TextRun({ text: `${obj.number || ''} `, color: DOCX_COLORS.accent, bold: true, size: 24 }),
                        new TextRun({ text: obj.title, bold: true, size: 24, color: DOCX_COLORS.primary }),
                    ],
                }),
                new Paragraph({
                    spacing: { after: 300, line: 320 },
                    indent: { left: 400 },
                    children: [new TextRun({ text: obj.description, size: 21, color: DOCX_COLORS.slateBody })],
                }),
            );
        });
    }

    nodes.push(new Paragraph({ children: [new PageBreak()] }));
    return nodes;
}

function parseTechDetails(raw: unknown): DocxTechDetailItem[] {
    if (!raw) return [];
    try {
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        return Array.isArray(parsed) ? (parsed as DocxTechDetailItem[]) : [];
    } catch {
        return [];
    }
}

export function buildHardwareSection(
    products: DocxProposalProduct[],
    simplifiedProductNames: Record<string, string>,
): DocxSectionChild[] {
    const hwProducts = products.filter(
        (p) => (isHardware(p) || isSupport(p) || isService(p)) && p.is_visible_on_proposal !== false,
    );
    if (hwProducts.length === 0) return [];

    const table = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        margins: { top: 150, bottom: 150, left: 200, right: 200 },
        borders: DATA_TABLE_BORDERS,
        rows: [
            new TableRow({
                tableHeader: true,
                height: { value: 400, rule: 'atLeast' },
                children: [
                    new TableCell({
                        shading: { fill: DOCX_COLORS.primary, type: ShadingType.CLEAR },
                        children: [
                            new Paragraph({
                                children: [new TextRun({ text: 'DESCRIÇÃO DO ITEM', bold: true, color: DOCX_COLORS.white, size: 18 })],
                                alignment: AlignmentType.CENTER,
                            }),
                        ],
                        verticalAlign: VerticalAlign.CENTER,
                    }),
                    new TableCell({
                        shading: { fill: DOCX_COLORS.primary, type: ShadingType.CLEAR },
                        children: [
                            new Paragraph({
                                children: [new TextRun({ text: 'QTD', bold: true, color: DOCX_COLORS.white, size: 18 })],
                                alignment: AlignmentType.CENTER,
                            }),
                        ],
                        width: { size: 15, type: WidthType.PERCENTAGE },
                        verticalAlign: VerticalAlign.CENTER,
                    }),
                ],
            }),
            ...hwProducts.flatMap((product) => {
                const row = new TableRow({
                    children: [
                        new TableCell({
                            children: [
                                new Paragraph({
                                    spacing: { before: 120, after: 120 },
                                    children: [
                                        new TextRun({
                                            text: simplifiedProductNames[product.name] || product.display_name || product.name,
                                            bold: true,
                                            size: 20,
                                            color: DOCX_COLORS.text,
                                        }),
                                        new TextRun({ text: product.sku ? `\nSKU: ${product.sku}` : '', size: 16, color: DOCX_COLORS.slateMuted }),
                                    ],
                                }),
                            ],
                            verticalAlign: VerticalAlign.CENTER,
                            margins: { left: 200 },
                        }),
                        new TableCell({
                            children: [
                                new Paragraph({
                                    text: String(product.quantity || 1),
                                    alignment: AlignmentType.CENTER,
                                    children: [new TextRun({ text: String(product.quantity || 1), size: 20, bold: true })],
                                }),
                            ],
                            verticalAlign: VerticalAlign.CENTER,
                        }),
                    ],
                });

                const details = parseTechDetails(product.tech_details);
                if (details.length === 0) return [row];

                const detailRow = new TableRow({
                    children: [
                        new TableCell({
                            columnSpan: 2,
                            margins: { left: 400, bottom: 100 },
                            children: details.map(
                                (detail) =>
                                    new Paragraph({
                                        spacing: { before: 20, after: 20 },
                                        children: [
                                            new TextRun({
                                                text: `• ${detail.label || detail.grid_label || 'Info'}: `,
                                                bold: true,
                                                size: 16,
                                                color: DOCX_COLORS.slateMuted,
                                            }),
                                            new TextRun({
                                                text: detail.description || detail.value || '',
                                                size: 16,
                                                color: DOCX_COLORS.slateBody,
                                            }),
                                        ],
                                    }),
                            ),
                        }),
                    ],
                });

                return [row, detailRow];
            }),
        ],
    });

    return [
        createDocxSectionHeading('02. ', 'Especificação Técnica'),
        table,
        new Paragraph({ children: [new PageBreak()] }),
    ];
}

export function buildSoftwareSection(
    products: DocxProposalProduct[],
    simplifiedProductNames: Record<string, string>,
): DocxSectionChild[] {
    const swProducts = products.filter((p) => isSoftware(p) && p.is_visible_on_proposal !== false);
    if (swProducts.length === 0) return [];

    return [
        createDocxSectionHeading('03. ', 'Software & Licenciamento'),
        ...swProducts.map(
            (product) =>
                new Paragraph({
                    children: [
                        new TextRun({ text: '■  ', color: DOCX_COLORS.accent, bold: true }),
                        new TextRun({
                            text: simplifiedProductNames[product.name] || product.display_name || product.name,
                            bold: true,
                            size: 22,
                            color: DOCX_COLORS.primary,
                        }),
                        new TextRun({ text: ` (Quantidade: ${product.quantity || 1})`, size: 20, color: DOCX_COLORS.slateMuted }),
                    ],
                    spacing: { before: 200, after: 100 },
                }),
        ),
        new Paragraph({ children: [new PageBreak()] }),
    ];
}

export function buildCustomNotesSection(editableTexts: Partial<EditableTexts>): DocxSectionChild[] {
    const customTitle = editableTexts.customNotesTitle || 'Notas Adicionais';
    const customContent = editableTexts.customNotesContent || '';
    if (!customContent.trim()) return [];

    return [
        new Paragraph({ children: [new PageBreak()] }),
        createDocxSectionHeading('05. ', customTitle),
        ...customContent
            .split('\n')
            .filter((line) => line.trim() !== '')
            .map(
                (line) =>
                    new Paragraph({
                        children: [new TextRun({ text: line, size: 20, color: DOCX_COLORS.text })],
                        spacing: { before: 100, after: 100 },
                        alignment: AlignmentType.JUSTIFIED,
                    }),
            ),
    ];
}
