import { describe, expect, it } from 'vitest';
import { rowMenuAccessibilityDisposition } from '../../test/e2e/row-menu-accessibility.mjs';

const clean = { violationsCount: 0, incompleteCount: 0, violations: [], incomplete: [] };
const bypass = { ...clean, incompleteCount: 1, incomplete: [{ rule: 'bypass', count: 1, samples: [{ resolved: true,
    levels: [{ tag: 'html' }], checks: ['internal-link-present', 'header-present', 'landmark'].map(id => ({ id, reason: 'undetermined' })) }] }] };
const proof = { skipNavigation: true, isolated: true, focus: true, visible: true,
    noRepeatedNavigation: true, backgroundBlocked: true, restored: true };

describe('row menu accessibility review evidence', () => {
    it('records a completely clean audit as automated pass', () => {
        expect(rowMenuAccessibilityDisposition(clean, clean, proof)).toBe('automated-pass');
    });
    it('resolves only the page-level WCAG 2.4.1 review with independent complete evidence, without changing the raw result', () => {
        const before = JSON.stringify(bypass);
        expect(rowMenuAccessibilityDisposition(bypass, clean, proof)).toBe('reviewed-wcag-2.4.1');
        expect(JSON.stringify(bypass)).toBe(before);
        for (const key of Object.keys(proof)) expect(rowMenuAccessibilityDisposition(bypass, clean, {...proof, [key]:false})).toBe('unresolved');
    });
    it('rejects any violation, additional incomplete rule or unresolved closed state', () => {
        for (const open of [ {...bypass, violationsCount:1}, {...bypass, incompleteCount:2}, {...bypass, incomplete:[{...bypass.incomplete[0], rule:'color-contrast'}]} ])
            expect(rowMenuAccessibilityDisposition(open, clean, proof)).toBe('unresolved');
        expect(rowMenuAccessibilityDisposition(bypass, bypass, proof)).toBe('unresolved');
        expect(rowMenuAccessibilityDisposition(bypass, {...clean,violationsCount:1}, proof)).toBe('unresolved');
    });
    it('rejects findings other than a single unresolved document-level bypass review', () => {
        const finding=bypass.incomplete[0], sample=finding.samples[0];
        for (const invalid of [{...finding,count:2},{...finding,samples:[]},{...finding,samples:[{...sample,levels:[{tag:'button'}]}]},
            {...finding,samples:[{...sample,checks:sample.checks.slice(1)}]}, {...finding,samples:[{...sample,checks:sample.checks.map(check=>({...check,reason:'other'}))}]}])
            expect(rowMenuAccessibilityDisposition({...bypass,incomplete:[invalid]},clean,proof)).toBe('unresolved');
    });
});
