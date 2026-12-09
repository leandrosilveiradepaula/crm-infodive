#!/usr/bin/env node
/**
 * Fiscaliza a fronteira front -> back (AD-1 / NFR-18 / História 3.6):
 * mede os imports em front/src fora de @crm/back/contracts/*, trava a contagem
 * contra a base versionada em front/boundary-baseline.json e falha se crescer.
 * Reduções são permitidas e podem atualizar a base via --update-baseline.
 * Na História 11.1 a regra vira erro total no ESLint.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(SCRIPT_DIR, '..');
export const DEFAULT_FRONT_DIR = resolve(REPO_ROOT, 'front');
export const DEFAULT_BASELINE_PATH = resolve(DEFAULT_FRONT_DIR, 'boundary-baseline.json');

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']);

/**
 * Lista única de isenções estreitas da fronteira front -> back, previstas no AD-1
 * (ARCHITECTURE-SPINE.md):
 * 1. Adaptador fino de rota CRM: front/src/app/api/crm/<domínio>/route.ts importando
 *    exatamente @crm/back/api/<domínio>, e nada mais desse arquivo.
 * 2. Adaptador de contexto Next.js: front/src/lib/next-request-adapter.ts importando
 *    exatamente @crm/back/lib/request-context.
 *
 * Qualquer outro import fora de @crm/back/contracts/* — inclusive nesses arquivos —
 * conta contra a base.
 */
export const AD1_THIN_ADAPTER_EXEMPTIONS = Object.freeze([
    Object.freeze({
        id: 'crm-domain-route-adapter',
        description: 'AD-1: front/src/app/api/crm/<domínio>/route.ts -> @crm/back/api/<domínio>',
        /**
         * @param {string} relativeFilePath Caminho relativo a front/ usando '/'
         * @param {string} specifier Specifier do import
         * @returns {boolean}
         */
        matches(relativeFilePath, specifier) {
            const routeMatch = /^src\/app\/api\/crm\/([^/]+)\/route\.ts$/.exec(relativeFilePath);
            if (!routeMatch) {
                return false;
            }
            return specifier === `@crm/back/api/${routeMatch[1]}`;
        },
    }),
    Object.freeze({
        id: 'next-request-context-adapter',
        description: 'AD-1: front/src/lib/next-request-adapter.ts -> @crm/back/lib/request-context',
        /**
         * @param {string} relativeFilePath Caminho relativo a front/ usando '/'
         * @param {string} specifier Specifier do import
         * @returns {boolean}
         */
        matches(relativeFilePath, specifier) {
            return (
                relativeFilePath === 'src/lib/next-request-adapter.ts'
                && specifier === '@crm/back/lib/request-context'
            );
        },
    }),
]);

/**
 * @param {string} filePath
 * @returns {string}
 */
function toPosixPath(filePath) {
    return filePath.replace(/\\/g, '/');
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function collectSourceFiles(dir) {
    /** @type {string[]} */
    const results = [];
    const entries = readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name),
    );
    for (const entry of entries) {
        if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === 'dist') {
            continue;
        }
        const fullPath = join(dir, entry.name);
        if (entry.isDirectory()) {
            results.push(...collectSourceFiles(fullPath));
        } else if (entry.isFile() && SOURCE_EXTENSIONS.has(extname(entry.name))) {
            results.push(fullPath);
        }
    }
    return results;
}

/**
 * @param {string} filePath
 * @returns {ts.ScriptKind}
 */
function scriptKindForFile(filePath) {
    const ext = extname(filePath);
    if (ext === '.tsx') return ts.ScriptKind.TSX;
    if (ext === '.jsx') return ts.ScriptKind.JSX;
    if (ext === '.js' || ext === '.mjs' || ext === '.cjs') return ts.ScriptKind.JS;
    return ts.ScriptKind.TS;
}

/**
 * Extrai todos os specifiers de import/re-export/import()/require() via AST do TypeScript.
 * @param {string} filePath
 * @param {string} content
 * @returns {Array<{ specifier: string; line: number }>}
 */
export function extractModuleSpecifiers(filePath, content) {
    const sourceFile = ts.createSourceFile(
        filePath,
        content,
        ts.ScriptTarget.Latest,
        true,
        scriptKindForFile(filePath),
    );
    /** @type {Array<{ specifier: string; line: number }>} */
    const found = [];

    /** @param {ts.Node} node */
    function visit(node) {
        if (
            (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
            && node.moduleSpecifier
            && ts.isStringLiteralLike(node.moduleSpecifier)
        ) {
            const { line } = sourceFile.getLineAndCharacterOfPosition(node.moduleSpecifier.getStart(sourceFile));
            found.push({ specifier: node.moduleSpecifier.text, line: line + 1 });
        } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
            const firstArg = node.arguments[0];
            const isDynamicImport = node.expression.kind === ts.SyntaxKind.ImportKeyword;
            const isRequireCall = ts.isIdentifier(node.expression) && node.expression.text === 'require';
            if ((isDynamicImport || isRequireCall) && ts.isStringLiteralLike(firstArg)) {
                const { line } = sourceFile.getLineAndCharacterOfPosition(firstArg.getStart(sourceFile));
                found.push({ specifier: firstArg.text, line: line + 1 });
            }
        }
        ts.forEachChild(node, visit);
    }

    visit(sourceFile);
    return found;
}

/**
 * Determina se um specifier aponta para @crm/back fora de @crm/back/contracts/*
 * ou para o diretório back/ por caminho relativo.
 * @param {string} absoluteFilePath
 * @param {string} specifier
 * @param {string} repoRoot
 * @returns {boolean}
 */
export function isNonContractBackSpecifier(absoluteFilePath, specifier, repoRoot) {
    if (specifier === '@crm/back/contracts' || specifier.startsWith('@crm/back/contracts/')) {
        return false;
    }
    if (specifier === '@crm/back' || specifier.startsWith('@crm/back/')) {
        return true;
    }
    if (specifier.startsWith('.')) {
        const resolvedTarget = resolve(dirname(absoluteFilePath), specifier);
        const relToRepo = toPosixPath(relative(repoRoot, resolvedTarget));
        if (relToRepo === 'back' || relToRepo.startsWith('back/')) {
            return true;
        }
    }
    return false;
}

/**
 * @param {string} relativeFilePath
 * @param {string} specifier
 * @returns {boolean}
 */
export function isExemptByAd1(relativeFilePath, specifier) {
    return AD1_THIN_ADAPTER_EXEMPTIONS.some((exemption) =>
        exemption.matches(relativeFilePath, specifier),
    );
}

/**
 * Varre front/src e retorna os imports fora de @crm/back/contracts/* (excluindo isenções AD-1).
 * @param {{ frontDir?: string; repoRoot?: string }} [options]
 * @returns {{ count: number; exemptCount: number; findings: Array<{ file: string; line: number; specifier: string }> }}
 */
export function scanFrontBackImports(options = {}) {
    const frontDir = resolve(options.frontDir ?? DEFAULT_FRONT_DIR);
    const repoRoot = resolve(options.repoRoot ?? resolve(frontDir, '..'));
    const srcDir = join(frontDir, 'src');
    const files = collectSourceFiles(srcDir);

    /** @type {Array<{ file: string; line: number; specifier: string }>} */
    const findings = [];
    let exemptCount = 0;

    for (const filePath of files) {
        const relativeFilePath = toPosixPath(relative(frontDir, filePath));
        const content = readFileSync(filePath, 'utf-8');
        const specifiers = extractModuleSpecifiers(filePath, content);

        for (const item of specifiers) {
            if (!isNonContractBackSpecifier(filePath, item.specifier, repoRoot)) {
                continue;
            }
            if (isExemptByAd1(relativeFilePath, item.specifier)) {
                exemptCount += 1;
                continue;
            }
            findings.push({
                file: relativeFilePath,
                line: item.line,
                specifier: item.specifier,
            });
        }
    }

    return {
        count: findings.length,
        exemptCount,
        findings,
    };
}

/**
 * @param {string} baselinePath
 * @returns {number}
 */
export function readBaselineCount(baselinePath = DEFAULT_BASELINE_PATH) {
    const raw = JSON.parse(readFileSync(baselinePath, 'utf-8'));
    if (
        !raw
        || typeof raw !== 'object'
        || typeof raw.maxNonContractBackImports !== 'number'
        || !Number.isInteger(raw.maxNonContractBackImports)
        || raw.maxNonContractBackImports < 0
    ) {
        throw new Error(
            `Arquivo de base inválido em ${baselinePath}: esperado inteiro >= 0 em maxNonContractBackImports.`,
        );
    }
    return raw.maxNonContractBackImports;
}

/**
 * @param {{ frontDir?: string; repoRoot?: string; baselinePath?: string; updateBaseline?: boolean }} [options]
 */
export function checkFrontBackBoundary(options = {}) {
    const frontDir = resolve(options.frontDir ?? DEFAULT_FRONT_DIR);
    const repoRoot = resolve(options.repoRoot ?? resolve(frontDir, '..'));
    const baselinePath = resolve(options.baselinePath ?? join(frontDir, 'boundary-baseline.json'));
    const updateBaseline = options.updateBaseline === true;

    const baseline = readBaselineCount(baselinePath);
    const scan = scanFrontBackImports({ frontDir, repoRoot });

    if (scan.count > baseline) {
        return {
            ok: false,
            baseline,
            current: scan.count,
            exemptCount: scan.exemptCount,
            updated: false,
            canRatchetDown: false,
            findings: scan.findings,
            message:
                `Fronteira front -> back violada: ${scan.count} imports fora de @crm/back/contracts/* `
                + `(base máxima: ${baseline}). Não adicione novos imports diretos do back; `
                + 'use @crm/back/contracts/* ou a rota /api/crm/*.',
        };
    }

    if (scan.count < baseline && updateBaseline) {
        writeFileSync(
            baselinePath,
            `${JSON.stringify({ maxNonContractBackImports: scan.count }, null, 2)}\n`,
            'utf-8',
        );
        return {
            ok: true,
            baseline: scan.count,
            previousBaseline: baseline,
            current: scan.count,
            exemptCount: scan.exemptCount,
            updated: true,
            canRatchetDown: false,
            findings: scan.findings,
            message:
                `Base da fronteira front -> back atualizada de ${baseline} para ${scan.count} `
                + `em ${baselinePath}.`,
        };
    }

    const canRatchetDown = scan.count < baseline;
    return {
        ok: true,
        baseline,
        current: scan.count,
        exemptCount: scan.exemptCount,
        updated: false,
        canRatchetDown,
        findings: scan.findings,
        message: canRatchetDown
            ? `Fronteira front -> back OK: ${scan.count} imports (base: ${baseline}, isenções AD-1: ${scan.exemptCount}). `
              + 'A contagem diminuiu; rode `npm run lint:boundary -- --update-baseline` para atualizar a base.'
            : `Fronteira front -> back OK: ${scan.count}/${baseline} imports (isenções AD-1: ${scan.exemptCount}).`,
    };
}

function main() {
    const updateBaseline = process.argv.includes('--update-baseline');
    const result = checkFrontBackBoundary({ updateBaseline });

    if (!result.ok) {
        process.stderr.write(`${result.message}\n`);
        for (const item of result.findings) {
            process.stderr.write(`  - ${item.file}:${item.line} -> ${item.specifier}\n`);
        }
        process.exit(1);
    }

    process.stdout.write(`${result.message}\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
    main();
}
