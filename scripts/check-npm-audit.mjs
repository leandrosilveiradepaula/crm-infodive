import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const SEVERITIES_FAILING = new Set(['high', 'critical']);
const GHSA_PATTERN = /^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @typedef {'high' | 'critical'} BlockingSeverity
 */

/**
 * @typedef {object} AuditException
 * @property {string} advisory
 * @property {string} package
 * @property {BlockingSeverity} severity
 * @property {string} reason
 * @property {string} owner
 * @property {string} reviewedAt
 * @property {string} reviewBy
 */

/**
 * @typedef {object} AuditFinding
 * @property {string} advisory
 * @property {string} package
 * @property {BlockingSeverity} severity
 * @property {string} title
 * @property {string} url
 * @property {string} range
 */

/**
 * @param {string} value
 * @returns {boolean}
 */
function isValidIsoDate(value) {
    if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) {
        return false;
    }
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return (
        parsed.getUTCFullYear() === year
        && parsed.getUTCMonth() === month - 1
        && parsed.getUTCDate() === day
    );
}

/**
 * @param {unknown} raw
 * @returns {string}
 */
function extractAdvisoryId(raw) {
    if (raw && typeof raw === 'object') {
        const entry = /** @type {{ url?: unknown; source?: unknown }} */ (raw);
        if (typeof entry.url === 'string' && entry.url.trim().length > 0) {
            const parts = entry.url.trim().split('/');
            const last = parts[parts.length - 1];
            if (last) {
                return last;
            }
        }
        if (entry.source !== undefined && entry.source !== null) {
            return String(entry.source);
        }
    }
    return 'UNKNOWN';
}

/**
 * @param {string} pkg
 * @param {string} advisory
 * @returns {string}
 */
function makeFindingKey(pkg, advisory) {
    return `${pkg.trim().toLowerCase()}::${advisory.trim().toUpperCase()}`;
}

/**
 * Extracts deduplicated high/critical findings from an `npm audit --json` v2 report.
 * @param {unknown} auditReport
 * @returns {AuditFinding[]}
 */
export function extractBlockingFindings(auditReport) {
    if (!auditReport || typeof auditReport !== 'object') {
        throw new Error('Relatório do npm audit inválido: JSON esperado como objeto.');
    }

    const report = /** @type {{ error?: { code?: string; summary?: string }; vulnerabilities?: Record<string, { name?: string; severity?: string; via?: unknown[] }> }} */ (auditReport);
    if (report.error) {
        const detail = report.error.summary || report.error.code || 'erro desconhecido';
        throw new Error(`npm audit retornou erro: ${detail}`);
    }

    if (!report.vulnerabilities || typeof report.vulnerabilities !== 'object') {
        throw new Error('Relatório do npm audit inválido: campo "vulnerabilities" ausente.');
    }

    /** @type {Map<string, AuditFinding>} */
    const findingsByKey = new Map();

    for (const [pkgKey, vuln] of Object.entries(report.vulnerabilities)) {
        if (!vuln || typeof vuln !== 'object') {
            continue;
        }
        const pkgName = typeof vuln.name === 'string' && vuln.name.trim() ? vuln.name.trim() : pkgKey;
        const viaList = Array.isArray(vuln.via) ? vuln.via : [];
        let hasDirectBlockingAdvisory = false;

        for (const viaEntry of viaList) {
            if (!viaEntry || typeof viaEntry !== 'object') {
                continue;
            }
            const advisoryObj = /** @type {{ severity?: unknown; title?: unknown; url?: unknown; range?: unknown }} */ (viaEntry);
            const severity = typeof advisoryObj.severity === 'string' ? advisoryObj.severity.toLowerCase() : '';
            if (!SEVERITIES_FAILING.has(severity)) {
                continue;
            }

            hasDirectBlockingAdvisory = true;
            const advisory = extractAdvisoryId(advisoryObj);
            const key = makeFindingKey(pkgName, advisory);
            if (!findingsByKey.has(key)) {
                findingsByKey.set(key, {
                    advisory,
                    package: pkgName,
                    severity: /** @type {BlockingSeverity} */ (severity),
                    title: typeof advisoryObj.title === 'string' ? advisoryObj.title : '',
                    url: typeof advisoryObj.url === 'string' ? advisoryObj.url : '',
                    range: typeof advisoryObj.range === 'string' ? advisoryObj.range : '',
                });
            }
        }

        const nodeSeverity = typeof vuln.severity === 'string' ? vuln.severity.toLowerCase() : '';
        if (!hasDirectBlockingAdvisory && SEVERITIES_FAILING.has(nodeSeverity)) {
            const linkedViaPackages = viaList.filter(
                (entry) => typeof entry === 'string' && Boolean(report.vulnerabilities?.[entry]),
            );
            if (linkedViaPackages.length === 0) {
                const advisory = `UNLINKED-${pkgName}`;
                const key = makeFindingKey(pkgName, advisory);
                if (!findingsByKey.has(key)) {
                    findingsByKey.set(key, {
                        advisory,
                        package: pkgName,
                        severity: /** @type {BlockingSeverity} */ (nodeSeverity),
                        title: 'Vulnerabilidade sem advisory direto no relatório npm audit',
                        url: '',
                        range: '',
                    });
                }
            }
        }
    }

    return Array.from(findingsByKey.values()).sort((a, b) =>
        `${a.package}:${a.advisory}`.localeCompare(`${b.package}:${b.advisory}`),
    );
}

/**
 * Validates the registered exceptions configuration.
 * @param {unknown} exceptionsConfig
 * @returns {{ valid: AuditException[]; invalid: Array<{ index: number; errors: string[]; entry: unknown }> }}
 */
export function validateExceptionsConfig(exceptionsConfig) {
    if (
        !exceptionsConfig
        || typeof exceptionsConfig !== 'object'
        || !Array.isArray(/** @type {{ exceptions?: unknown }} */ (exceptionsConfig).exceptions)
    ) {
        return {
            valid: [],
            invalid: [
                {
                    index: -1,
                    errors: ['Arquivo de exceções deve ser um objeto com o array "exceptions".'],
                    entry: exceptionsConfig,
                },
            ],
        };
    }

    const rawExceptions = /** @type {{ exceptions: unknown[] }} */ (exceptionsConfig).exceptions;
    /** @type {AuditException[]} */
    const valid = [];
    /** @type {Array<{ index: number; errors: string[]; entry: unknown }>} */
    const invalid = [];
    const seenKeys = new Set();

    rawExceptions.forEach((entry, index) => {
        const errors = [];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
            invalid.push({ index, errors: ['Exceção deve ser um objeto.'], entry });
            return;
        }

        const item = /** @type {Record<string, unknown>} */ (entry);
        const advisory = typeof item.advisory === 'string' ? item.advisory.trim() : '';
        const pkg = typeof item.package === 'string' ? item.package.trim() : '';
        const severity = typeof item.severity === 'string' ? item.severity.trim().toLowerCase() : '';
        const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
        const owner = typeof item.owner === 'string' ? item.owner.trim() : '';
        const reviewedAt = typeof item.reviewedAt === 'string' ? item.reviewedAt.trim() : '';
        const reviewBy = typeof item.reviewBy === 'string' ? item.reviewBy.trim() : '';

        if (!advisory || !GHSA_PATTERN.test(advisory)) {
            errors.push('Campo "advisory" obrigatório no formato GHSA-xxxx-xxxx-xxxx.');
        }
        if (!pkg) {
            errors.push('Campo "package" obrigatório.');
        }
        if (!SEVERITIES_FAILING.has(severity)) {
            errors.push('Campo "severity" obrigatório ("high" ou "critical").');
        }
        if (!reason) {
            errors.push('Campo "reason" obrigatório.');
        }
        if (!owner) {
            errors.push('Campo "owner" obrigatório.');
        }
        if (!isValidIsoDate(reviewedAt)) {
            errors.push('Campo "reviewedAt" obrigatório no formato YYYY-MM-DD válido.');
        }
        if (!isValidIsoDate(reviewBy)) {
            errors.push('Campo "reviewBy" obrigatório no formato YYYY-MM-DD válido.');
        }
        if (isValidIsoDate(reviewedAt) && isValidIsoDate(reviewBy) && reviewBy < reviewedAt) {
            errors.push('Campo "reviewBy" não pode ser anterior a "reviewedAt".');
        }

        if (advisory && pkg) {
            const key = makeFindingKey(pkg, advisory);
            if (seenKeys.has(key)) {
                errors.push(`Exceção duplicada para ${pkg} (${advisory}).`);
            } else {
                seenKeys.add(key);
            }
        }

        if (errors.length > 0) {
            invalid.push({ index, errors, entry });
            return;
        }

        valid.push({
            advisory,
            package: pkg,
            severity: /** @type {BlockingSeverity} */ (severity),
            reason,
            owner,
            reviewedAt,
            reviewBy,
        });
    });

    return { valid, invalid };
}

/**
 * Evaluates an `npm audit --json` report against registered exceptions.
 * @param {object} params
 * @param {unknown} params.auditReport
 * @param {unknown} params.exceptionsConfig
 * @param {string} [params.today] ISO date YYYY-MM-DD
 */
export function evaluateNpmAudit({
    auditReport,
    exceptionsConfig,
    today = new Date().toISOString().slice(0, 10),
}) {
    if (!isValidIsoDate(today)) {
        throw new Error(`Data de referência inválida: ${today}`);
    }

    const findings = extractBlockingFindings(auditReport);
    const { valid: validExceptions, invalid: invalidExceptions } = validateExceptionsConfig(exceptionsConfig);

    /** @type {Map<string, AuditFinding>} */
    const findingsByKey = new Map();
    for (const finding of findings) {
        findingsByKey.set(makeFindingKey(finding.package, finding.advisory), finding);
    }

    /** @type {AuditException[]} */
    const expiredExceptions = [];
    /** @type {AuditException[]} */
    const orphanExceptions = [];
    /** @type {Array<{ finding: AuditFinding; exception: AuditException }>} */
    const severityMismatches = [];
    /** @type {Map<string, AuditException>} */
    const activeApprovedByKey = new Map();

    for (const exception of validExceptions) {
        const key = makeFindingKey(exception.package, exception.advisory);
        const matchingFinding = findingsByKey.get(key);

        if (!matchingFinding) {
            orphanExceptions.push(exception);
            continue;
        }

        if (exception.reviewBy < today) {
            expiredExceptions.push(exception);
            continue;
        }

        if (exception.severity !== matchingFinding.severity) {
            severityMismatches.push({ finding: matchingFinding, exception });
            continue;
        }

        activeApprovedByKey.set(key, exception);
    }

    /** @type {AuditFinding[]} */
    const approvedFindings = [];
    /** @type {AuditFinding[]} */
    const unapprovedFindings = [];

    for (const finding of findings) {
        const key = makeFindingKey(finding.package, finding.advisory);
        if (activeApprovedByKey.has(key)) {
            approvedFindings.push(finding);
        } else {
            unapprovedFindings.push(finding);
        }
    }

    const ok = (
        invalidExceptions.length === 0
        && expiredExceptions.length === 0
        && orphanExceptions.length === 0
        && severityMismatches.length === 0
        && unapprovedFindings.length === 0
    );

    return {
        ok,
        today,
        findings,
        approvedFindings,
        unapprovedFindings,
        invalidExceptions,
        expiredExceptions,
        orphanExceptions,
        severityMismatches,
    };
}

/**
 * Formats a human-readable report of the audit evaluation.
 * @param {ReturnType<typeof evaluateNpmAudit>} result
 * @returns {string}
 */
export function formatAuditResult(result) {
    const lines = [
        `Auditoria de dependências (nível high+, referência ${result.today}): ${result.findings.length} achado(s), ${result.approvedFindings.length} com decisão registrada válida.`,
    ];

    if (result.invalidExceptions.length > 0) {
        lines.push('', 'Exceções inválidas ou incompletas:');
        for (const item of result.invalidExceptions) {
            lines.push(`  - [índice ${item.index}] ${item.errors.join(' ')}`);
        }
    }

    if (result.expiredExceptions.length > 0) {
        lines.push('', 'Exceções vencidas (reviewBy expirado):');
        for (const item of result.expiredExceptions) {
            lines.push(`  - ${item.package} (${item.advisory}) — dono: ${item.owner}, reviewBy: ${item.reviewBy}`);
        }
    }

    if (result.orphanExceptions.length > 0) {
        lines.push('', 'Exceções órfãs (não correspondem a nenhuma vulnerabilidade high/critical atual):');
        for (const item of result.orphanExceptions) {
            lines.push(`  - ${item.package} (${item.advisory}) — remova de security/npm-audit-exceptions.json`);
        }
    }

    if (result.severityMismatches.length > 0) {
        lines.push('', 'Exceções com severidade divergente do relatório:');
        for (const { finding, exception } of result.severityMismatches) {
            lines.push(`  - ${finding.package} (${finding.advisory}): exceção=${exception.severity}, relatório=${finding.severity}`);
        }
    }

    if (result.unapprovedFindings.length > 0) {
        lines.push('', 'Vulnerabilidades high/critical sem decisão registrada válida:');
        for (const finding of result.unapprovedFindings) {
            lines.push(`  - [${finding.severity}] ${finding.package} (${finding.advisory}): ${finding.title}`);
        }
    }

    return lines.join('\n');
}

function runCli() {
    const scriptDir = dirname(fileURLToPath(import.meta.url));
    const repoRoot = resolve(scriptDir, '..');
    const exceptionsPath = resolve(repoRoot, 'security/npm-audit-exceptions.json');

    const exceptionsRaw = readFileSync(exceptionsPath, 'utf8');
    const exceptionsConfig = JSON.parse(exceptionsRaw);

    const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const auditExec = spawnSync(npmCmd, ['audit', '--json'], {
        cwd: repoRoot,
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
    });

    if (auditExec.error) {
        throw new Error(`Falha ao executar npm audit: ${auditExec.error.message}`);
    }

    const stdout = (auditExec.stdout || '').trim();
    if (!stdout) {
        const stderr = (auditExec.stderr || '').trim();
        throw new Error(`npm audit não retornou JSON. stderr: ${stderr || '(vazio)'}`);
    }

    let auditReport;
    try {
        auditReport = JSON.parse(stdout);
    } catch (error) {
        throw new Error(
            `Não foi possível interpretar a saída JSON do npm audit: ${error instanceof Error ? error.message : String(error)}`,
        );
    }

    const result = evaluateNpmAudit({ auditReport, exceptionsConfig });
    const summary = formatAuditResult(result);

    if (!result.ok) {
        process.stderr.write(`${summary}\n`);
        process.exit(1);
    }

    process.stdout.write(`${summary}\n`);
}

const isDirectExecution = process.argv[1]
    && pathToFileURL(resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
    try {
        runCli();
    } catch (error) {
        process.stderr.write(
            `Erro na auditoria de dependências: ${error instanceof Error ? error.message : String(error)}\n`,
        );
        process.exit(1);
    }
}
