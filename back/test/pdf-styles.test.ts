import { describe, expect, it } from 'vitest';
import { defaultColors, getPdfColors, getPdfStyles } from '../src/pdf/pdfStyles';
import { proposalDocumentColors } from '../src/contracts/proposal-document-colors';

describe('proposal PDF color theme overrides', () => {
    it('uses approved paper defaults when organization colors are omitted', () => {
        expect(defaultColors).toEqual(proposalDocumentColors);
        expect(getPdfColors()).toEqual(proposalDocumentColors);
        expect(getPdfColors('', '')).toEqual(proposalDocumentColors);
    });

    it('overrides primary and falls back accent to primary when accent is omitted', () => {
        const colors = getPdfColors('#123456');
        expect(colors.primary).toBe('#123456');
        expect(colors.accent).toBe('#123456');
        expect(colors.white).toBe(proposalDocumentColors.white);
    });

    it('applies distinct primary and accent overrides into generated PDF styles', () => {
        const colors = getPdfColors('#123456', '#abcdef');
        expect(colors.primary).toBe('#123456');
        expect(colors.accent).toBe('#abcdef');

        const styles = getPdfStyles(colors);
        expect(styles.page.color).toBe('#123456');
        expect(styles.sectionTitle.color).toBe('#123456');
        expect(styles.sectionTitleAccent.color).toBe('#abcdef');
        expect(styles.titleUnderline.backgroundColor).toBe('#abcdef');
    });
});
