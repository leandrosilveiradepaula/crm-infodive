/** PowerPoint does not flow content, so the blocks are measured and split here. */
import type { OutlineBlock } from './proposal-outline';

export const SLIDE_TOP = 0.9;
export const SLIDE_BOTTOM = 5.2;
const AREA = SLIDE_BOTTOM - SLIDE_TOP;
const LINE = 0.2;
const GAP = 0.1;
const CHARS_PER_LINE = 100;
/** Lines that always fit one empty slide, with room for a table header. */
const MAX_LINES = Math.floor((AREA - 0.6) / LINE);

export interface PlacedBlock {
    block: OutlineBlock;
    y: number;
    h: number;
}

/** Breaks a value into lines that fit the width, then groups them into chunks that fit a slide. */
function wrap(value: string, width: number): string[] {
    return value.split('\n').flatMap((paragraph) => {
        const lines: string[] = [];
        let line = '';
        for (const word of paragraph.split(' ')) {
            if (line && line.length + word.length + 1 > width) {
                lines.push(line);
                line = word;
            } else {
                line = line ? `${line} ${word}` : word;
            }
        }
        lines.push(line);
        return lines;
    });
}

function chunk<T>(items: T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

const cellWidth = (columns: number) => Math.max(8, Math.floor(CHARS_PER_LINE / columns));
const rowLines = (row: string[]) => Math.max(...row.map(cell => wrap(cell, cellWidth(row.length)).length));
const rowHeight = (row: string[]) => rowLines(row) * LINE + 0.08;

/** A row taller than a slide continues on following rows. */
function splitRow(row: string[]): string[][] {
    if (rowLines(row) <= MAX_LINES) return [row];
    const cells = row.map(cell => chunk(wrap(cell, cellWidth(row.length)), MAX_LINES));
    const parts = Math.max(...cells.map(cell => cell.length));
    return Array.from({ length: parts }, (_, index) => cells.map(cell => cell[index]?.join('\n') ?? ''));
}

function height(block: OutlineBlock): number {
    switch (block.kind) {
        case 'heading': return wrap(block.text, 80).length * 0.26;
        case 'text': return wrap(block.text, CHARS_PER_LINE).length * LINE;
        case 'bullets': return block.items.reduce((sum, item) => sum + wrap(item, CHARS_PER_LINE).length * LINE, 0);
        case 'table': return (block.header ? 0.3 : 0) + block.rows.reduce((sum, row) => sum + rowHeight(row), 0);
    }
}

/** The first part of a block that fits the space left, and what remains of it. */
function split(block: OutlineBlock, space: number): [OutlineBlock | null, OutlineBlock | null] {
    if (height(block) <= space) return [block, null];
    switch (block.kind) {
        case 'heading': return [null, block];
        case 'text': {
            const lines = wrap(block.text, CHARS_PER_LINE);
            const fit = Math.floor(space / LINE);
            if (fit < 1) return [null, block];
            return [{ kind: 'text', text: lines.slice(0, fit).join('\n') }, { kind: 'text', text: lines.slice(fit).join('\n') }];
        }
        case 'bullets': {
            let count = 0;
            while (count < block.items.length && height({ kind: 'bullets', items: block.items.slice(0, count + 1) }) <= space) count++;
            if (count === 0) return [null, block];
            return [{ kind: 'bullets', items: block.items.slice(0, count) }, { kind: 'bullets', items: block.items.slice(count) }];
        }
        case 'table': {
            const rows = block.rows.flatMap(splitRow);
            let count = 0;
            while (count < rows.length && height({ ...block, rows: rows.slice(0, count + 1) }) <= space) count++;
            if (count === 0) return [null, { ...block, rows }];
            const rest = rows.slice(count);
            return [{ ...block, rows: rows.slice(0, count) }, rest.length ? { ...block, rows: rest } : null];
        }
    }
}

export function paginateSlides(blocks: OutlineBlock[]): PlacedBlock[][] {
    const slides: PlacedBlock[][] = [[]];
    let y = SLIDE_TOP;
    const newSlide = () => {
        slides.push([]);
        y = SLIDE_TOP;
    };

    for (const block of blocks) {
        // A heading is not left alone at the bottom of a slide.
        if (block.kind === 'heading' && y > SLIDE_TOP && y + height(block) + 0.8 > SLIDE_BOTTOM) newSlide();
        let pending: OutlineBlock | null = block;
        while (pending) {
            const [head, rest]: [OutlineBlock | null, OutlineBlock | null] = split(pending, SLIDE_BOTTOM - y);
            if (head) {
                const h = height(head);
                slides[slides.length - 1]!.push({ block: head, y, h });
                y += h + GAP;
            } else if (y === SLIDE_TOP) {
                // Nothing smaller to cut: place it whole rather than loop.
                slides[slides.length - 1]!.push({ block: pending, y, h: AREA });
                y = SLIDE_BOTTOM;
                pending = null;
                continue;
            }
            pending = rest;
            if (pending) newSlide();
        }
    }
    return slides.filter(slide => slide.length > 0);
}
