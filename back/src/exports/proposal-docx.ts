import {
    AlignmentType, BorderStyle, Document, Footer, Header, HeadingLevel, ImageRun, Packer, PageNumber, Paragraph,
    ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import { getPdfColors } from '../pdf/pdfStyles';
import { loadExportImage, type ExportImage } from './export-image';
import type { ProposalExportData } from './proposal-export-data';
import { buildProposalOutline, type OutlineBlock } from './proposal-outline';

type DocxChild = Paragraph | Table;
interface Palette { primary: string; accent: string; text: string; border: string; light: string; white: string }

const hex = (color: string) => color.replace('#', '');

/** One TextRun per line, so line breaks inside a value survive. */
const runs = (value: string, style: { bold?: boolean; color?: string; size?: number } = {}) =>
    value.split('\n').map((line, index) => new TextRun({ ...style, text: line, break: index === 0 ? 0 : 1 }));

function table(block: Extract<OutlineBlock, { kind: 'table' }>, palette: Palette): Table {
    const line = { style: BorderStyle.SINGLE, size: 4, color: palette.border };
    const row = (cells: string[], header: boolean) => new TableRow({
        tableHeader: header,
        children: cells.map(value => new TableCell({
            ...(header ? { shading: { fill: palette.primary, type: ShadingType.CLEAR } } : {}),
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [new Paragraph({ children: runs(value, header ? { bold: true, color: palette.white, size: 18 } : { size: 18 }) })],
        })),
    });
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
        rows: [...(block.header ? [row(block.header, true)] : []), ...block.rows.map(cells => row(cells, false))],
    });
}

function renderBlock(block: OutlineBlock, palette: Palette): DocxChild[] {
    switch (block.kind) {
        case 'heading':
            return [new Paragraph({ heading: HeadingLevel.HEADING_2, children: runs(block.text) })];
        case 'text':
            return [new Paragraph({ children: runs(block.text) })];
        case 'bullets':
            return block.items.map(item => new Paragraph({ bullet: { level: 0 }, children: runs(item) }));
        case 'table':
            // Word merges adjacent tables, so each one is followed by an empty paragraph.
            return [table(block, palette), new Paragraph({})];
    }
}

const picture = (image: ExportImage, width: number, height: number) =>
    new Paragraph({ children: [new ImageRun({ data: image.data, type: image.type, transformation: { width, height } })] });

export async function renderProposalDocx(data: ProposalExportData): Promise<Buffer> {
    const colors = getPdfColors(data.themePrimary, data.themeAccent);
    const palette: Palette = {
        primary: hex(colors.primary), accent: hex(colors.accent), text: hex(colors.text),
        border: hex(colors.border), light: hex(colors.textLight), white: hex(colors.white),
    };
    const [logo, clientLogo] = await Promise.all([loadExportImage(data.brand.logoSrc), loadExportImage(data.config.clientLogo)]);

    const children = buildProposalOutline(data).flatMap((section, index): DocxChild[] => [
        ...(section.id === 'cover' ? [
            ...(logo ? [picture(logo, 160, 48)] : []),
            ...(clientLogo ? [picture(clientLogo, 80, 80)] : []),
        ] : []),
        new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: index > 0, children: runs(section.title) }),
        ...section.blocks.flatMap(block => renderBlock(block, palette)),
    ]);

    const document = new Document({
        title: data.editableTexts.proposalTitle,
        creator: data.brand.name,
        styles: {
            default: {
                heading1: { run: { size: 32, bold: true, color: palette.primary, font: 'Arial' }, paragraph: { spacing: { before: 200, after: 300 } } },
                heading2: { run: { size: 24, bold: true, color: palette.accent, font: 'Arial' }, paragraph: { spacing: { before: 200, after: 120 } } },
                document: { run: { size: 22, color: palette.text, font: 'Arial' }, paragraph: { spacing: { after: 120 } } },
            },
        },
        sections: [{
            properties: { page: { margin: { top: 1000, bottom: 1000, left: 1000, right: 1000 } } },
            headers: { default: new Header({ children: [new Paragraph({ children: runs(data.brand.name, { bold: true, color: palette.primary, size: 18 }) })] }) },
            footers: {
                default: new Footer({
                    children: [new Paragraph({
                        alignment: AlignmentType.CENTER,
                        children: [
                            new TextRun({ text: `${data.brand.name} - Confidencial   `, size: 18, color: palette.light }),
                            new TextRun({ children: [PageNumber.CURRENT], size: 18, color: palette.accent, bold: true }),
                        ],
                    })],
                }),
            },
            children,
        }],
    });
    return Packer.toBuffer(document);
}
