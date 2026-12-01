// Fail closed if the required browser journeys were skipped or their evidence is stale.
import { readFileSync } from 'node:fs';
import { evaluateProductCoverage } from './lib/product-qa-coverage.mjs';
try {
    const [file, expectedSha, ...extra] = process.argv.slice(2);
    if (!file || !/^[a-f0-9]{40}$/.test(expectedSha || '') || extra.length) throw Error('arguments');
    const report = JSON.parse(readFileSync(file, 'utf8'));
    if (report.candidateSha !== expectedSha || report.target !== 'local-isolated' ||
        !Array.isArray(report.failures) || report.failures.length || report.coverage?.pass !== true) throw Error('identity or status');
    const coverage = evaluateProductCoverage(report.checks);
    if (!coverage.pass) throw Error('coverage');
    console.log('CRM_PRODUCT_EVIDENCE_VERIFIED=' + JSON.stringify({sha:expectedSha,passed:coverage.actual}));
} catch {
    console.error('CRM_PRODUCT_EVIDENCE_MISSING_OR_INVALID');
    process.exitCode = 1;
}
