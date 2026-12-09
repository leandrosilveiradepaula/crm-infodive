import { describe, expect, it } from 'vitest';
import { statToneClasses } from '../src/design-system/stat-tones';

describe('Semantic stat tones', () => {
    it('exposes the full set of typed semantic tones', () => {
        expect(Object.keys(statToneClasses).sort()).toEqual([
            'destructive',
            'info',
            'neutral',
            'primary',
            'success',
            'warning',
        ]);
    });
});
