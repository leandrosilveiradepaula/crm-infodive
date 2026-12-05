import {
    AlignmentType,
    BorderStyle,
    HeadingLevel,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    WidthType,
} from 'docx';
import {
    buildProposalDisplayGroups,
    buildProposalDisplayItem,
    formatProposalDisplayCurrency,
} from '@/components/proposals/proposalDisplayValues';
import { sortProductsHierarchically } from '@/utils/productSorting';
import {
    createDocxSectionHeading,
    DATA_TABLE_BORDERS,
    DOCX_COLORS,
    type DocxProposalConfig,
    type DocxProposalProduct,
    type DocxSectionChild,
} from './docxTypesAndStyles';

function createInvestmentHeaderRow(): TableRow {
    const cell = (text: string, widthPct?: number) =>
        new TableCell({
            shading: { fill: DOCX_COLORS.primary, type: ShadingType.CLEAR },
            children: [
                new Paragraph({
                    children: [new TextRun({ text, bold: true, color: DOCX_COLORS.white, size: 18 })],
                    alignment: AlignmentType.CENTER,
                }),
            ],
            ...(widthPct ? { width: { size: widthPct, type: WidthType.PERCENTAGE } } : {}),
        });

    return new TableRow({
        tableHeader: true,
        children: [
            cell('ITEM'),
            cell('QUANTIDADE', 15),
            cell('VALOR UNITÁRIO', 25),
            cell('INVESTIMENTO', 25),
        ],
    });
}

function createInvestmentItemRow(
    displayName: string,
    quantity: number,
    unitPriceFormatted: string,
    subtotalFormatted: string,
): TableRow {
    return new TableRow({
        children: [
            new TableCell({
                children: [
                    new Paragraph({
                        spacing: { before: 100, after: 100 },
                        children: [new TextRun({ text: displayName, size: 20 })],
                    }),
                ],
                margins: { left: 200 },
            }),
            new TableCell({
                children: [
                    new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [new TextRun({ text: String(quantity), size: 20, bold: true })],
                    }),
                ],
            }),
            new TableCell({
                children: [
                    new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        children: [new TextRun({ text: unitPriceFormatted, size: 20, bold: true })],
                    }),
                ],
                margins: { right: 200 },
            }),
            new TableCell({
                children: [
                    new Paragraph({
                        alignment: AlignmentType.RIGHT,
                        children: [new TextRun({ text: subtotalFormatted, size: 20, bold: true })],
                    }),
                ],
                margins: { right: 200 },
            }),
        ],
    });
}

function buildBillingProductNames(
    mainProducts: DocxProposalProduct[],
    distId: string,
    simplifiedProductNames: Record<string, string>,
): string {
    const normalized = Array.from(
        new Set(
            mainProducts
                .filter((p) => p.distributor_id === distId)
                .map((p) => {
                    const name = (simplifiedProductNames[p.name] || p.display_name || p.name || '').toString();
                    return name.replace(/[\s\u00A0\u1680\u180e\u2000-\u200a\u202f\u205f\u3000\ufeff]+/g, ' ').trim();
                })
                .filter(Boolean),
        ),
    );

    return normalized
        .reduce<string[]>((acc, val) => {
            const clean = val.toLowerCase();
            if (!acc.some((n) => n.toLowerCase() === clean)) {
                acc.push(val);
            }
            return acc;
        }, [])
        .join(' • ');
}

export function buildInvestmentSection(
    products: DocxProposalProduct[],
    config: DocxProposalConfig,
    simplifiedProductNames: Record<string, string>,
): DocxSectionChild[] {
    const nodes: DocxSectionChild[] = [];
    const investmentProducts = sortProductsHierarchically(products);
    const mainProducts = investmentProducts.filter((p) => !p.is_optional);
    const optionalProducts = investmentProducts.filter((p) => p.is_optional && p.is_visible_on_proposal !== false);
    const investmentGroups = buildProposalDisplayGroups(mainProducts);

    if (investmentGroups.length > 0) {
        nodes.push(createDocxSectionHeading('04. ', 'Resumo do Investimento'));

        investmentGroups.forEach((group) => {
            nodes.push(
                new Paragraph({
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 200, after: 200 },
                    children: [new TextRun({ text: group.title, color: DOCX_COLORS.primary, bold: true, size: 24 })],
                }),
                new Table({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    margins: { top: 150, bottom: 150, left: 200, right: 200 },
                    borders: DATA_TABLE_BORDERS,
                    rows: [
                        createInvestmentHeaderRow(),
                        ...group.items.map((item) => {
                            const p = item.product;
                            return createInvestmentItemRow(
                                simplifiedProductNames[p.name] || p.display_name || p.name,
                                item.quantity,
                                formatProposalDisplayCurrency(item.unitPrice, item.currency),
                                formatProposalDisplayCurrency(item.subtotal, item.currency),
                            );
                        }),
                        ...group.totals.map(
                            (total) =>
                                new TableRow({
                                    children: [
                                        new TableCell({
                                            shading: { fill: DOCX_COLORS.light, type: ShadingType.CLEAR },
                                            children: [
                                                new Paragraph({
                                                    children: [new TextRun({ text: total.totalLabel, bold: true, color: DOCX_COLORS.primary, size: 22 })],
                                                }),
                                            ],
                                            margins: { left: 200 },
                                        }),
                                        new TableCell({ shading: { fill: DOCX_COLORS.light, type: ShadingType.CLEAR }, children: [new Paragraph({ children: [] })] }),
                                        new TableCell({ shading: { fill: DOCX_COLORS.light, type: ShadingType.CLEAR }, children: [new Paragraph({ children: [] })] }),
                                        new TableCell({
                                            shading: { fill: DOCX_COLORS.light, type: ShadingType.CLEAR },
                                            children: [
                                                new Paragraph({
                                                    alignment: AlignmentType.RIGHT,
                                                    children: [
                                                        new TextRun({
                                                            text: formatProposalDisplayCurrency(total.subtotal, total.currency),
                                                            bold: true,
                                                            color: DOCX_COLORS.accent,
                                                            size: 24,
                                                        }),
                                                    ],
                                                }),
                                            ],
                                            margins: { right: 200 },
                                        }),
                                    ],
                                }),
                        ),
                    ],
                }),
            );
        });
    }

    if (optionalProducts.length > 0) {
        nodes.push(
            new Paragraph({
                heading: HeadingLevel.HEADING_2,
                spacing: { before: 400, after: 200 },
                children: [new TextRun({ text: 'Opções Adicionais / Alternativas', color: DOCX_COLORS.primary, bold: true, size: 24 })],
            }),
            new Table({
                width: { size: 100, type: WidthType.PERCENTAGE },
                margins: { top: 150, bottom: 150, left: 200, right: 200 },
                borders: DATA_TABLE_BORDERS,
                rows: [
                    createInvestmentHeaderRow(),
                    ...optionalProducts.map((product) => {
                        const item = buildProposalDisplayItem(product);
                        return createInvestmentItemRow(
                            simplifiedProductNames[product.name] || product.display_name || product.name,
                            item.quantity,
                            formatProposalDisplayCurrency(item.unitPrice, item.currency),
                            formatProposalDisplayCurrency(item.subtotal, item.currency),
                        );
                    }),
                ],
            }),
        );
    }

    const showBilling = config.showBillingInfo !== false;
    if (showBilling && !config.isPriceStudy) {
        const billingOverrides = config.billingOverrides || {};
        const usedDistIds = [...new Set(mainProducts.map((p) => p.distributor_id).filter((id): id is string => Boolean(id)))];

        if (usedDistIds.length > 0) {
            nodes.push(
                new Paragraph({
                    heading: HeadingLevel.HEADING_2,
                    spacing: { before: 400, after: 200 },
                    children: [new TextRun({ text: 'Informações de Faturamento', color: DOCX_COLORS.primary, bold: true, size: 24 })],
                }),
            );

            usedDistIds.forEach((distId) => {
                const override = billingOverrides[distId];
                const productInGroup = mainProducts.find((p) => p.distributor_id === distId);
                const displayName = override?.selectedBranchName || productInGroup?.distributor_name || 'Distribuidor';
                const displayCnpj = override?.selectedCnpj || productInGroup?.distributor_cnpj || '';
                const displayTerms = override?.paymentTerms;

                nodes.push(
                    new Table({
                        width: { size: 100, type: WidthType.PERCENTAGE },
                        borders: {
                            top: { style: BorderStyle.SINGLE, size: 4, color: DOCX_COLORS.border },
                            bottom: { style: BorderStyle.SINGLE, size: 4, color: DOCX_COLORS.border },
                            left: { style: BorderStyle.SINGLE, size: 12, color: DOCX_COLORS.accent },
                            right: { style: BorderStyle.SINGLE, size: 4, color: DOCX_COLORS.border },
                        },
                        rows: [
                            new TableRow({
                                children: [
                                    new TableCell({
                                        shading: { fill: DOCX_COLORS.light, type: ShadingType.CLEAR },
                                        children: [
                                            new Paragraph({
                                                children: [
                                                    new TextRun({ text: 'FATURAMENTO DIRETO: ', bold: true, size: 16, color: DOCX_COLORS.accent }),
                                                    new TextRun({ text: displayName, bold: true, size: 22, color: DOCX_COLORS.primary }),
                                                ],
                                            }),
                                            new Paragraph({
                                                children: [
                                                    new TextRun({ text: 'CNPJ: ', bold: true, size: 18, color: DOCX_COLORS.text }),
                                                    new TextRun({ text: displayCnpj, size: 18, color: DOCX_COLORS.text }),
                                                ],
                                            }),
                                            new Paragraph({
                                                spacing: { before: 200 },
                                                children: [new TextRun({ text: 'PRODUTOS NESTE FATURAMENTO:', bold: true, size: 16, color: DOCX_COLORS.slateMuted })],
                                            }),
                                            new Paragraph({
                                                children: [
                                                    new TextRun({
                                                        text: buildBillingProductNames(mainProducts, distId, simplifiedProductNames),
                                                        size: 16,
                                                        color: DOCX_COLORS.text,
                                                        bold: true,
                                                    }),
                                                ],
                                            }),
                                            ...(displayTerms
                                                ? [
                                                      new Paragraph({
                                                          spacing: { before: 200 },
                                                          children: [new TextRun({ text: 'CONDIÇÕES DE PAGAMENTO:', bold: true, size: 18, color: DOCX_COLORS.accent })],
                                                      }),
                                                      ...displayTerms.split(';').map(
                                                          (term) =>
                                                              new Paragraph({
                                                                  children: [new TextRun({ text: `• ${term.trim()}`, size: 18, color: DOCX_COLORS.text })],
                                                                  indent: { left: 400 },
                                                              }),
                                                      ),
                                                  ]
                                                : []),
                                        ],
                                        margins: { top: 200, bottom: 200, left: 200, right: 200 },
                                    }),
                                ],
                            }),
                        ],
                    }),
                    new Paragraph({ spacing: { after: 200 } }),
                );
            });
        }
    }

    return nodes;
}
