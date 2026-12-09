import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countViolations,
  compareCounts,
  countOperationalTypographyViolations,
  countSemanticTypographyOverrides,
  findOperationalFormTypographyIssues,
} from '../scripts/check-design-token-policy.mjs';

test('detects local palette, gradients, typography, radius and shadows', () => {
  const counts = countViolations('bg-gradient-to-r from-blue-50 to-white text-emerald-600 text-[9px] rounded-xl shadow-lg');
  assert.equal(counts['literal-palette'], 2);
  assert.equal(counts['gradient-local'], 1);
  assert.equal(counts['font-size-local'], 1);
  assert.equal(counts['radius-local'], 1);
  assert.equal(counts['shadow-local'], 1);
});

test('semantic tokens do not increase styling debt', () => {
  const counts = countViolations('ds-panel-financial ds-type-label bg-surface-raised text-success-readable shadow-control-ui rounded-[var(--radius-panel)]');
  assert.ok(Object.values(counts).every(n => n === 0));
});

test('allows debt reduction and blocks increases', () => {
  assert.equal(compareCounts('text-blue-500 text-blue-600', 'text-blue-600').length, 0);
  assert.equal(compareCounts('text-blue-500', 'text-blue-600 text-green-500').length, 1);
});

test('operational typography rejects decorative local decisions and keeps document scope explicit', () => {
  const file = 'src/components/dashboard/TasksWidget.tsx';
  const counts = countOperationalTypographyViolations(file, 'font-black uppercase tracking-widest leading-none');
  assert.equal(Object.values(counts).reduce((sum, n) => sum+n, 0), 4);
  assert.ok(Object.values(countOperationalTypographyViolations(file, 'ds-type-record ds-case-default tracking-normal')).every(n => n === 0));
  assert.deepEqual(countOperationalTypographyViolations('src/components/proposals/ProposalCoverPage.tsx', 'uppercase font-black'), {});
  assert.deepEqual(countOperationalTypographyViolations('front/src/components/proposals/ProposalCoverPage.tsx', 'uppercase font-black'), {});
  assert.deepEqual(countOperationalTypographyViolations('back/src/pdf/PdfCoverPage.tsx', 'uppercase font-black'), {});
  assert.ok(countOperationalTypographyViolations(file, 'text-transform: uppercase;')['type-inline-case']);
});

test('one semantic role owns the entire typography tuple', () => {
  assert.equal(countSemanticTypographyOverrides('className="ds-type-body font-bold"'), 1);
  assert.equal(countSemanticTypographyOverrides('className={`ds-type-metadata leading-relaxed ${active}`}'), 1);
  assert.equal(countSemanticTypographyOverrides('ds-type-record ds-type-body'), 1);
  assert.equal(countSemanticTypographyOverrides('ds-type-label font-[var(--ds-type-metric-weight)]'), 1);
  assert.equal(countSemanticTypographyOverrides('ds-type-body sm:text-body-ui'), 1);
  assert.equal(countSemanticTypographyOverrides('className="ds-type-emphasis text-foreground"'), 0);
  assert.equal(countSemanticTypographyOverrides('className="ds-type-metadata-emphasis text-muted-foreground"'), 0);
});

test('operational form typography enforces ds-type-control and central select contract', () => {
  assert.deepEqual(
    findOperationalFormTypographyIssues('front/src/components/example.tsx', '<input className="ds-type-control" /><input type="checkbox" /><NativeSelect className="ds-type-control" />'),
    [],
  );
  assert.equal(
    findOperationalFormTypographyIssues('front/src/components/example.tsx', '<input className="ds-type-body" />').length,
    1,
  );
  assert.equal(
    findOperationalFormTypographyIssues('front/src/components/example.tsx', '<select className="ds-type-control appearance-none" />').length,
    2,
  );
  assert.deepEqual(
    findOperationalFormTypographyIssues('front/src/components/ui/native-select.tsx', '<select className="ds-type-control" />'),
    [],
  );
});
