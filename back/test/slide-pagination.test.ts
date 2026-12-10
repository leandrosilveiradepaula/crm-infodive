import { describe, expect, it } from 'vitest';
import type { OutlineBlock } from '../src/exports/proposal-outline';
import { paginateSlides, SLIDE_BOTTOM } from '../src/exports/slide-pagination';

const words = (count: number) => Array.from({ length: count }, (_, index) => `w${index}`).join(' ');
const placedText = (blocks: OutlineBlock[]) => blocks.flatMap((block) => {
    if (block.kind === 'table') return block.rows.flat();
    return block.kind === 'bullets' ? block.items : [block.text];
}).join(' ').split(/\s+/).filter(Boolean);

describe('PPTX slide pagination', () => {
    it('spreads long content over slides without losing or overflowing anything', () => {
        const blocks: OutlineBlock[] = [
            { kind: 'heading', text: 'Title' },
            { kind: 'text', text: words(900) },
            { kind: 'bullets', items: Array.from({ length: 60 }, (_, index) => `bullet${index}`) },
            { kind: 'table', header: ['Item', 'Qtd'], rows: Array.from({ length: 50 }, (_, index) => [`row${index}`, '1']) },
            { kind: 'table', rows: [[Array.from({ length: 70 }, (_, index) => `spec${index}`).join('\n'), '1']] },
        ];
        const slides = paginateSlides(blocks);
        expect(slides.length).toBeGreaterThan(3);
        for (const slide of slides) {
            for (const { y, h } of slide) expect(y + h).toBeLessThanOrEqual(SLIDE_BOTTOM + 0.001);
        }
        const output = placedText(slides.flat().map(placed => placed.block));
        const missing = placedText(blocks).filter(word => !output.includes(word));
        expect(missing).toEqual([]);
        const tables = slides.flat().map(placed => placed.block).filter(block => block.kind === 'table' && block.header);
        expect(tables.length).toBeGreaterThan(1);
    });
});
