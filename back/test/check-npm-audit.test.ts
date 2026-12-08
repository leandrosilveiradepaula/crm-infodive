import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
    evaluateNpmAudit,
    formatAuditResult,
    validateExceptionsConfig,
} from '../../scripts/check-npm-audit.mjs';

function makeAuditReport(
    vulnerabilities: Record<
        string,
        {
            name: string;
            severity: 'low' | 'moderate' | 'high' | 'critical';
            via: Array<
                | string
                | {
                      source?: number;
                      title: string;
                      url: string;
                      severity: 'low' | 'moderate' | 'high' | 'critical';
                      range: string;
                  }
            >;
        }
    >,
) {
    return {
        auditReportVersion: 2,
        vulnerabilities,
    };
}

describe('scripts/check-npm-audit.mjs', () => {
    const referenceDate = '2026-12-08';

    it('passes when npm audit reports zero vulnerabilities or only low/moderate findings', () => {
        const cleanResult = evaluateNpmAudit({
            auditReport: makeAuditReport({}),
            exceptionsConfig: { exceptions: [] },
            today: referenceDate,
        });
        expect(cleanResult.ok).toBe(true);
        expect(cleanResult.findings).toEqual([]);

        const moderateOnlyResult = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'sample-mod': {
                    name: 'sample-mod',
                    severity: 'moderate',
                    via: [
                        {
                            title: 'Moderate advisory',
                            url: 'https://github.com/advisories/GHSA-1111-2222-3333',
                            severity: 'moderate',
                            range: '<1.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: { exceptions: [] },
            today: referenceDate,
        });
        expect(moderateOnlyResult.ok).toBe(true);
        expect(moderateOnlyResult.findings).toEqual([]);
    });

    it('fails when a high or critical vulnerability has no registered exception', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'sample-lib': {
                    name: 'sample-lib',
                    severity: 'high',
                    via: [
                        {
                            title: 'Sample high vulnerability',
                            url: 'https://github.com/advisories/GHSA-aaaa-bbbb-cccc',
                            severity: 'high',
                            range: '<2.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: { exceptions: [] },
            today: referenceDate,
        });

        expect(result.ok).toBe(false);
        expect(result.unapprovedFindings).toHaveLength(1);
        expect(result.unapprovedFindings[0]).toMatchObject({
            package: 'sample-lib',
            advisory: 'GHSA-aaaa-bbbb-cccc',
            severity: 'high',
        });
        expect(formatAuditResult(result)).toContain('GHSA-aaaa-bbbb-cccc');
    });

    it('passes when every high/critical vulnerability has a valid, unexpired exception', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'parent-pkg': {
                    name: 'parent-pkg',
                    severity: 'high',
                    via: ['leaf-pkg'],
                },
                'leaf-pkg': {
                    name: 'leaf-pkg',
                    severity: 'high',
                    via: [
                        {
                            title: 'Leaf high issue',
                            url: 'https://github.com/advisories/GHSA-dddd-eeee-ffff',
                            severity: 'high',
                            range: '<=1.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: {
                exceptions: [
                    {
                        advisory: 'GHSA-dddd-eeee-ffff',
                        package: 'leaf-pkg',
                        severity: 'high',
                        reason: 'Caminho vulnerável não alcançado pelo código em produção.',
                        owner: 'lnss7',
                        reviewedAt: '2026-12-08',
                        reviewBy: '2027-03-08',
                    },
                ],
            },
            today: referenceDate,
        });

        expect(result.ok).toBe(true);
        expect(result.approvedFindings).toHaveLength(1);
        expect(result.unapprovedFindings).toEqual([]);
        expect(result.orphanExceptions).toEqual([]);
    });

    it('fails when a matching exception is expired (reviewBy < today)', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'leaf-pkg': {
                    name: 'leaf-pkg',
                    severity: 'high',
                    via: [
                        {
                            title: 'Expired exception issue',
                            url: 'https://github.com/advisories/GHSA-1234-5678-9abc',
                            severity: 'high',
                            range: '<=1.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: {
                exceptions: [
                    {
                        advisory: 'GHSA-1234-5678-9abc',
                        package: 'leaf-pkg',
                        severity: 'high',
                        reason: 'Exceção expirada para teste.',
                        owner: 'lnss7',
                        reviewedAt: '2026-06-01',
                        reviewBy: '2026-12-07',
                    },
                ],
            },
            today: referenceDate,
        });

        expect(result.ok).toBe(false);
        expect(result.expiredExceptions).toHaveLength(1);
        expect(result.unapprovedFindings).toHaveLength(1);
        expect(formatAuditResult(result)).toContain('Exceções vencidas');
    });

    it('fails when an exception entry is incomplete or malformed', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'leaf-pkg': {
                    name: 'leaf-pkg',
                    severity: 'high',
                    via: [
                        {
                            title: 'Incomplete exception issue',
                            url: 'https://github.com/advisories/GHSA-9999-8888-7777',
                            severity: 'high',
                            range: '<=1.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: {
                exceptions: [
                    {
                        advisory: 'GHSA-9999-8888-7777',
                        package: 'leaf-pkg',
                        severity: 'high',
                        reason: '',
                        owner: '',
                        reviewedAt: '2026-12-08',
                        reviewBy: 'not-a-date',
                    },
                ],
            },
            today: referenceDate,
        });

        expect(result.ok).toBe(false);
        expect(result.invalidExceptions).toHaveLength(1);
        expect(result.invalidExceptions[0].errors.length).toBeGreaterThanOrEqual(3);
        expect(result.unapprovedFindings).toHaveLength(1);
    });

    it('fails when a registered exception is orphaned (not present in current audit)', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({}),
            exceptionsConfig: {
                exceptions: [
                    {
                        advisory: 'GHSA-0000-1111-2222',
                        package: 'already-fixed-pkg',
                        severity: 'high',
                        reason: 'Já foi corrigido no lockfile.',
                        owner: 'lnss7',
                        reviewedAt: '2026-12-08',
                        reviewBy: '2027-03-08',
                    },
                ],
            },
            today: referenceDate,
        });

        expect(result.ok).toBe(false);
        expect(result.orphanExceptions).toHaveLength(1);
        expect(result.orphanExceptions[0].package).toBe('already-fixed-pkg');
        expect(formatAuditResult(result)).toContain('Exceções órfãs');
    });

    it('fails when an exception severity does not match the audit report severity', () => {
        const result = evaluateNpmAudit({
            auditReport: makeAuditReport({
                'leaf-pkg': {
                    name: 'leaf-pkg',
                    severity: 'critical',
                    via: [
                        {
                            title: 'Escalated critical issue',
                            url: 'https://github.com/advisories/GHSA-4444-5555-6666',
                            severity: 'critical',
                            range: '<=1.0.0',
                        },
                    ],
                },
            }),
            exceptionsConfig: {
                exceptions: [
                    {
                        advisory: 'GHSA-4444-5555-6666',
                        package: 'leaf-pkg',
                        severity: 'high',
                        reason: 'Registrado originalmente como high.',
                        owner: 'lnss7',
                        reviewedAt: '2026-12-08',
                        reviewBy: '2027-03-08',
                    },
                ],
            },
            today: referenceDate,
        });

        expect(result.ok).toBe(false);
        expect(result.severityMismatches).toHaveLength(1);
        expect(result.unapprovedFindings).toHaveLength(1);
    });

    it('validates the repository security/npm-audit-exceptions.json schema', () => {
        const configPath = fileURLToPath(
            new URL('../../security/npm-audit-exceptions.json', import.meta.url),
        );
        const config = JSON.parse(readFileSync(configPath, 'utf8'));
        const validation = validateExceptionsConfig(config);

        expect(validation.invalid).toEqual([]);
        expect(validation.valid.length).toBeGreaterThan(0);
    });
});
