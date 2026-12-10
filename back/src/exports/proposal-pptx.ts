import PptxGenJS from 'pptxgenjs';
import { getPdfColors } from '../pdf/pdfStyles';
import { loadExportImage } from './export-image';
import type { ProposalExportData } from './proposal-export-data';
import { buildProposalOutline, type OutlineBlock, type OutlineSection } from './proposal-outline';
import { paginateSlides } from './slide-pagination';

interface Palette { primary: string; accent: string; text: string; border: string; white: string }

const hex = (color: string) => color.replace('#', '');
const LEFT = 0.4;
const WIDTH = 9.2;
const FONT = 'Arial';

function addBlock(slide: PptxGenJS.Slide, block: OutlineBlock, y: number, h: number, palette: Palette) {
    const box = { x: LEFT, y, w: WIDTH, h, fontFace: FONT, margin: 0, valign: 'top' as const };
    switch (block.kind) {
        case 'heading':
            slide.addText(block.text, { ...box, fontSize: 13, bold: true, color: palette.accent });
            return;
        case 'text':
            slide.addText(block.text, { ...box, fontSize: 11, color: palette.text });
            return;
        case 'bullets':
            slide.addText(block.items.map(item => ({ text: item, options: { bullet: true, breakLine: true } })),
                { ...box, fontSize: 11, color: palette.text });
            return;
        case 'table': {
            const header = block.header?.map(value => ({ text: value, options: { bold: true, color: palette.white, fill: { color: palette.primary } } }));
            slide.addTable([...(header ? [header] : []), ...block.rows.map(row => row.map(value => ({ text: value })))], {
                x: LEFT, y, w: WIDTH, fontFace: FONT, fontSize: 10, color: palette.text,
                border: { type: 'solid', pt: 0.5, color: palette.border },
            });
        }
    }
}

function addCover(pptx: PptxGenJS, section: OutlineSection, palette: Palette, images: { logo?: string; clientLogo?: string }) {
    const slide = pptx.addSlide();
    slide.addShape('rect', { x: 0, y: 0, w: 10, h: 0.12, fill: { color: palette.primary } });
    if (images.logo) slide.addImage({ data: images.logo, x: LEFT, y: 0.35, w: 1.7, h: 0.5 });
    if (images.clientLogo) slide.addImage({ data: images.clientLogo, x: 8.7, y: 0.35, w: 0.9, h: 0.9 });
    slide.addText(section.title, { x: LEFT, y: 1.3, w: WIDTH, h: 1.1, fontFace: FONT, fontSize: 26, bold: true, color: palette.primary, margin: 0 });
    let y = 2.55;
    for (const block of section.blocks) {
        addBlock(slide, block, y, 0.4, palette);
        y += 0.5;
    }
}

const asDataUri = async (source: string | undefined) => {
    const image = await loadExportImage(source);
    return image ? `data:image/${image.type === 'png' ? 'png' : 'jpeg'};base64,${image.data.toString('base64')}` : undefined;
};

/** Native slides (text and tables), so the Seller can edit them in PowerPoint. */
export async function renderProposalPptx(data: ProposalExportData): Promise<Buffer> {
    const colors = getPdfColors(data.themePrimary, data.themeAccent);
    const palette: Palette = {
        primary: hex(colors.primary), accent: hex(colors.accent), text: hex(colors.text),
        border: hex(colors.border), white: hex(colors.white),
    };
    const [logo, clientLogo] = await Promise.all([asDataUri(data.brand.logoSrc), asDataUri(data.config.clientLogo)]);

    const pptx = new PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';
    pptx.title = data.editableTexts.proposalTitle;
    pptx.company = data.brand.name;

    for (const section of buildProposalOutline(data)) {
        if (section.id === 'cover') {
            addCover(pptx, section, palette, { logo, clientLogo });
            continue;
        }
        for (const placed of paginateSlides(section.blocks)) {
            const slide = pptx.addSlide();
            slide.addShape('rect', { x: 0, y: 0, w: 10, h: 0.12, fill: { color: palette.primary } });
            slide.addText(section.title, { x: LEFT, y: 0.25, w: WIDTH, h: 0.5, fontFace: FONT, fontSize: 20, bold: true, color: palette.primary, margin: 0 });
            for (const { block, y, h } of placed) addBlock(slide, block, y, h, palette);
            slide.addText(`${data.brand.name} - Confidencial`, { x: LEFT, y: 5.3, w: WIDTH, h: 0.2, fontFace: FONT, fontSize: 8, color: palette.text, align: 'center' });
        }
    }
    return await pptx.write({ outputType: 'nodebuffer' }) as Buffer;
}
