import { describe, expect, it } from 'vitest';
import { splitNativeSelectLayout } from '../src/design-system/native-select-layout';

describe('native select frame contract', () => {
    it('preserves responsive directory filter geometry on the frame', () => {
        expect(
            splitNativeSelectLayout(
                'h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none bg-card ds-type-control',
            ),
        ).toEqual({
            frame: 'min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none',
            field: 'h-10 bg-card ds-type-control',
        });
    });

    it('preserves input surface, focus and text and relocates only external layout', () => {
        expect(
            splitNativeSelectLayout(
                'mt-1 w-full min-w-[200px] max-w-full focus-visible:ring-ring/50 px-2 text-foreground h-11',
            ),
        ).toEqual({
            frame: 'mt-1 w-full min-w-[200px] max-w-full',
            field: 'focus-visible:ring-ring/50 px-2 text-foreground h-11',
        });
    });
});
