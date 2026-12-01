import { describe, expect, it } from 'vitest';
import { splitNativeSelectLayout } from '../src/design-system/native-select-layout';
import { readFileSync } from 'node:fs';

describe('native select frame contract', () => {
  it('preserves responsive directory filter geometry on the frame', () => {
    expect(splitNativeSelectLayout('h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none bg-card ds-type-control')).toEqual({
      frame: 'min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none',
      field: 'h-10 bg-card ds-type-control',
    });
  });
  it('preserves input surface, focus and text and relocates only external layout', () => {
    expect(splitNativeSelectLayout('mt-1 w-full min-w-[200px] max-w-full focus-visible:ring-ring/50 px-2 text-foreground h-11')).toEqual({
      frame: 'mt-1 w-full min-w-[200px] max-w-full',
      field: 'focus-visible:ring-ring/50 px-2 text-foreground h-11',
    });
  });
  it('uses a separate decorative arrow instead of a background image', () => {
    const css = readFileSync('src/design-system/tokens.css', 'utf8');
    const selectRule = css.match(/select\.ds-native-select-field[^{}]*\{([^{}]*)\}/)?.[1];
    expect(selectRule).toContain('appearance: none');
    expect(selectRule).not.toMatch(/background(?:-image)?\s*:/);
    const component = readFileSync('src/components/ui/native-select.tsx', 'utf8');
    expect(component).toContain('aria-hidden="true"');
    expect(component).toContain('ref={ref}');
  });
});
