import { describe, expect, it } from 'vitest';
import { ownSemanticTypography } from '../src/design-system/semantic-typography';
import { cn } from '../src/lib/utils';

describe('runtime semantic typography ownership', () => {
  it('prevents consumer classes overriding a shared primitive role', () => {
    expect(ownSemanticTypography('ds-type-label text-metadata-ui font-bold ds-case-default tracking-normal text-muted-foreground')).toBe('ds-type-label ds-case-default text-muted-foreground');
    expect(ownSemanticTypography('ds-type-badge font-semibold text-metadata-ui border-border')).toBe('ds-type-badge border-border');
    expect(cn('ds-type-control h-8', 'sm:text-metadata-ui font-bold ds-type-label bg-primary')).toBe('ds-type-control h-8 bg-primary');
  });
  it('preserves semantic color, layout, numeric and descendant styles', () => {
    const classes = 'ds-type-record text-foreground text-[color:var(--primary)] tabular-nums px-2 [&_svg]:font-bold placeholder:text-metadata-ui file:font-medium';
    expect(ownSemanticTypography(classes)).toBe(classes);
    expect(ownSemanticTypography('ds-type-control ds-type-control font-[var(--ds-type-control-weight)] md:leading-tight')).toBe('ds-type-control');
  });
  it('preserves nonsemantic document and code typography', () => {
    const classes = 'ds-print-document text-metadata-ui font-bold tracking-wide';
    expect(ownSemanticTypography(classes)).toBe(classes);
    expect(ownSemanticTypography('ds-type-code font-mono')).toBe('ds-type-code font-mono');
  });
});
