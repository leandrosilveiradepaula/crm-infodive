import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

const REPO_ROOT = resolve(__dirname, '../../..');

const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const IDENTIFIER_REGEX = /^[a-z_][a-z0-9_]*$/;
const ALLOWED_ROLES = new Set(['service_role', 'authenticated', 'anon']);

export const COMMERCIAL_SCHEMA_BOOTSTRAP_FILES = [
    'test/fixtures/sql/QA_SUPABASE_IDENTITY_BASELINE.sql',
    'test/fixtures/sql/QA_SUPABASE_COMMERCIAL_SCHEMA.sql',
    'test/e2e/local-qa/commercial-transaction-fixture.sql',
    'back/supabase/migrations-archive/20261027123000_service_desk_crm_module.sql',
    'back/supabase/migrations-archive/20261027145000_service_desk_private_attachments.sql',
    'back/supabase/migrations-archive/20261129171349_crm_commercial_transactions.sql',
] as const;

const MINIMAL_AUTH_STUB_SQL = `
DO $$
BEGIN
  BEGIN
    CREATE ROLE anon NOLOGIN;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL;
  END;
  BEGIN
    CREATE ROLE authenticated NOLOGIN;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL;
  END;
  BEGIN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  EXCEPTION WHEN duplicate_object OR unique_violation THEN
    NULL;
  END;
END
$$;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
`;

export function validateLocalPostgresDsn(rawDsn: string): URL {
    let parsed: URL;
    try {
        parsed = new URL(rawDsn);
    } catch {
        throw new Error('CRM_PG_UNSAFE_TARGET: invalid PostgreSQL DSN');
    }

    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
        throw new Error(`CRM_PG_UNSAFE_TARGET: unsupported DSN protocol "${parsed.protocol}"`);
    }

    const normalizedHost = parsed.hostname.toLowerCase();
    if (!ALLOWED_LOCAL_HOSTS.has(normalizedHost)) {
        throw new Error(
            `CRM_PG_UNSAFE_TARGET: refusing non-local host "${parsed.hostname}" (only 127.0.0.1 or localhost allowed)`,
        );
    }

    if (!parsed.pathname || parsed.pathname === '/') {
        throw new Error('CRM_PG_UNSAFE_TARGET: DSN must include a database name');
    }

    return parsed;
}

export function resolveCharacterizationPgDsn(
    env: Record<string, string | undefined> = process.env,
): string | null {
    const raw = env.CRM_CHARACTERIZATION_PG_DSN?.trim();
    const required = env.CRM_CHARACTERIZATION_PG_REQUIRED === 'true';

    if (!raw) {
        if (required) {
            throw new Error(
                'CRM_PG_REQUIRED: CRM_CHARACTERIZATION_PG_DSN must be set when CRM_CHARACTERIZATION_PG_REQUIRED=true',
            );
        }
        return null;
    }

    validateLocalPostgresDsn(raw);
    return raw;
}

export function sqlText(value: string | null | undefined): string {
    if (value == null) return 'NULL';
    return `'${value.replace(/'/g, "''")}'`;
}

export function sqlUuid(value: string | null | undefined): string {
    if (value == null) return 'NULL';
    if (!UUID_REGEX.test(value)) {
        throw new Error(`Invalid UUID literal: "${value}"`);
    }
    return `'${value}'::uuid`;
}

export function sqlNumber(value: number | null | undefined): string {
    if (value == null) return 'NULL';
    if (!Number.isFinite(value)) {
        throw new Error(`Invalid numeric literal: ${String(value)}`);
    }
    return String(value);
}

export function sqlBool(value: boolean | null | undefined): string {
    if (value == null) return 'NULL';
    return value ? 'true' : 'false';
}

export function sqlJsonb(value: unknown): string {
    return `${sqlText(JSON.stringify(value))}::jsonb`;
}

function formatPsqlFailure(error: unknown): string {
    if (error && typeof error === 'object') {
        const execErr = error as { stderr?: string | Buffer; stdout?: string | Buffer; message?: string };
        const stderr =
            typeof execErr.stderr === 'string'
                ? execErr.stderr
                : execErr.stderr?.toString('utf-8') ?? '';
        const stdout =
            typeof execErr.stdout === 'string'
                ? execErr.stdout
                : execErr.stdout?.toString('utf-8') ?? '';
        const details = [stderr.trim(), stdout.trim()].filter(Boolean).join('\n');
        if (details) return details;
        if (execErr.message) return execErr.message;
    }
    return String(error);
}

function runPsql(dsn: string, args: string[], input?: string): string {
    try {
        return execFileSync('psql', [dsn, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
            input,
            encoding: 'utf-8',
            timeout: 30_000,
            stdio: ['pipe', 'pipe', 'pipe'],
        });
    } catch (error) {
        throw new Error(formatPsqlFailure(error));
    }
}

export interface DisposableCommercialDb {
    readonly dbName: string;
    readonly dsn: string;
    execSql: (sqlStatement: string) => string;
    queryJson: <T>(sqlExpression: string) => T;
    callRpcJson: <T>(fnName: string, argsSql: string[], role?: 'service_role' | 'authenticated' | 'anon') => T;
    expectRpcError: (
        fnName: string,
        argsSql: string[],
        role?: 'service_role' | 'authenticated' | 'anon',
    ) => string;
    cleanup: () => void;
}

export function createDisposableCommercialDb(adminDsn: string): DisposableCommercialDb {
    const parsedAdmin = validateLocalPostgresDsn(adminDsn);
    const dbName = `crm_char_${randomBytes(6).toString('hex')}`;
    if (!IDENTIFIER_REGEX.test(dbName)) {
        throw new Error(`Invalid disposable database name: ${dbName}`);
    }

    const dbUrl = new URL(parsedAdmin.toString());
    dbUrl.pathname = `/${dbName}`;
    const dbDsn = dbUrl.toString();

    const dropDb = (): void => {
        runPsql(adminDsn, ['-t', '-A'], `DROP DATABASE IF EXISTS ${dbName} WITH (FORCE);`);
    };

    runPsql(adminDsn, ['-t', '-A'], `CREATE DATABASE ${dbName};`);

    try {
        runPsql(dbDsn, ['-t', '-A'], MINIMAL_AUTH_STUB_SQL);
        for (const relativeFile of COMMERCIAL_SCHEMA_BOOTSTRAP_FILES) {
            const fullPath = resolve(REPO_ROOT, relativeFile);
            runPsql(dbDsn, ['-f', fullPath]);
        }
    } catch (error) {
        try {
            dropDb();
        } catch {
            // Preserve the original bootstrap error if cleanup also fails.
        }
        throw error;
    }

    const execSql = (sqlStatement: string): string => {
        return runPsql(dbDsn, ['-t', '-A'], sqlStatement).trim();
    };

    const queryJson = <T>(sqlExpression: string): T => {
        const raw = execSql(`SELECT (${sqlExpression})::text;`);
        return JSON.parse(raw) as T;
    };

    const buildRpcSql = (
        fnName: string,
        argsSql: string[],
        role: 'service_role' | 'authenticated' | 'anon',
    ): string => {
        if (!IDENTIFIER_REGEX.test(fnName)) {
            throw new Error(`Invalid RPC function name: "${fnName}"`);
        }
        if (!ALLOWED_ROLES.has(role)) {
            throw new Error(`Invalid PostgreSQL role: "${role}"`);
        }
        return [
            'BEGIN;',
            `SET LOCAL ROLE ${role};`,
            `SELECT public.${fnName}(${argsSql.join(', ')})::text;`,
            'COMMIT;',
        ].join('\n');
    };

    const callRpcJson = <T>(
        fnName: string,
        argsSql: string[],
        role: 'service_role' | 'authenticated' | 'anon' = 'service_role',
    ): T => {
        const raw = execSql(buildRpcSql(fnName, argsSql, role));
        return JSON.parse(raw) as T;
    };

    const expectRpcError = (
        fnName: string,
        argsSql: string[],
        role: 'service_role' | 'authenticated' | 'anon' = 'service_role',
    ): string => {
        try {
            execSql(buildRpcSql(fnName, argsSql, role));
        } catch (error) {
            return error instanceof Error ? error.message : String(error);
        }
        throw new Error(`Expected RPC public.${fnName} to fail, but it succeeded`);
    };

    return {
        dbName,
        dsn: dbDsn,
        execSql,
        queryJson,
        callRpcJson,
        expectRpcError,
        cleanup: dropDb,
    };
}
