import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll } from 'vitest';

export const REPO_ROOT = resolve(__dirname, '../../..');
export const BOOTSTRAP_ROLES_SQL = resolve(REPO_ROOT, 'back/db/bootstrap-roles.sql');

function validateLocalDsn(raw: string): URL {
    let parsed: URL;
    try {
        parsed = new URL(raw);
    } catch {
        throw new Error('CRM_FOUNDATION_PG_UNSAFE_TARGET: invalid PostgreSQL DSN');
    }
    if (!['postgres:', 'postgresql:'].includes(parsed.protocol)
        || !['127.0.0.1', 'localhost'].includes(parsed.hostname.toLowerCase())
        || !parsed.pathname || parsed.pathname === '/') {
        throw new Error('CRM_FOUNDATION_PG_UNSAFE_TARGET: only an explicit local database is allowed');
    }
    return parsed;
}

function resolveFoundationPgDsn(): string | null {
    const raw = process.env.CRM_FOUNDATION_PG_DSN?.trim();
    if (!raw) {
        if (process.env.CRM_FOUNDATION_PG_REQUIRED === 'true') {
            throw new Error('CRM_FOUNDATION_PG_REQUIRED: CRM_FOUNDATION_PG_DSN must be set');
        }
        return null;
    }
    validateLocalDsn(raw);
    return raw;
}

export const pgDsn = resolveFoundationPgDsn();
type DatabaseRole = 'crm_migrator' | 'crm_app' | 'crm_public' | 'crm_ops' | 'crm_backup';

export function runPsql(dsn: string, args: string[]): void {
    execFileSync('psql', [dsn, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
        encoding: 'utf-8', timeout: 30_000, stdio: ['pipe', 'pipe', 'pipe'],
    });
}

/** Each suite owns a disposable DB. A session lock serializes the bootstrap of
 * cluster-wide roles, whose random passwords must not race across test files. */
export function useFoundationDatabase() {
    const dbName = `crm_found_${randomBytes(6).toString('hex')}`;
    const passwords: Record<DatabaseRole, string> = {
        crm_migrator: randomBytes(24).toString('hex'),
        crm_app: randomBytes(24).toString('hex'),
        crm_public: randomBytes(24).toString('hex'),
        crm_ops: randomBytes(24).toString('hex'),
        crm_backup: randomBytes(24).toString('hex'),
    };
    const pools: Pool[] = [];
    const cleanups: Array<() => Promise<void>> = [];
    let adminPool: Pool | undefined;
    let control: PoolClient | undefined;
    let dbDsn: string;
    let created = false;

    function roleDsn(role: DatabaseRole): string {
        const url = new URL(dbDsn);
        url.username = role;
        url.password = passwords[role];
        return url.toString();
    }

    function rolePool(role?: DatabaseRole, max = 5): Pool {
        const pool = new Pool({ connectionString: role ? roleDsn(role) : dbDsn, max });
        pools.push(pool);
        return pool;
    }

    function bootstrapRoles(): void {
        const variables = Object.entries(passwords).flatMap(([role, password]) => ['-v', `${role}_password=${password}`]);
        runPsql(dbDsn, [...variables, '-f', BOOTSTRAP_ROLES_SQL]);
    }

    function migrate(): void {
        const result = spawnSync('npm', ['run', 'db:migrate'], {
            cwd: REPO_ROOT,
            env: { ...process.env, DATABASE_URL_MIGRATOR: roleDsn('crm_migrator') },
            encoding: 'utf-8', timeout: 60_000,
        });
        if (result.status !== 0) {
            // Do not print driver errors that can contain connection credentials.
            throw new Error(`CRM_FOUNDATION_MIGRATION_FAILED: exit ${String(result.status)}`);
        }
    }

    beforeAll(async () => {
        if (!pgDsn) throw new Error('CRM_FOUNDATION_PG_REQUIRED: missing DSN');
        const baseUrl = validateLocalDsn(pgDsn);
        adminPool = new Pool({ connectionString: pgDsn, max: 1 });
        control = await adminPool.connect();
        await control.query('SELECT pg_advisory_lock(320032)');
        await control.query(`CREATE DATABASE ${dbName}`);
        created = true;
        baseUrl.pathname = `/${dbName}`;
        dbDsn = baseUrl.toString();
        bootstrapRoles();
        migrate();
    }, 120_000);

    afterAll(async () => {
        try {
            await Promise.all(cleanups.map((cleanup) => cleanup()));
            await Promise.all(pools.filter((pool) => !pool.ended).map((pool) => pool.end()));
            if (created) await control?.query(`DROP DATABASE ${dbName} WITH (FORCE)`);
        } finally {
            if (control) {
                await control.query('SELECT pg_advisory_unlock(320032)');
                control.release();
            }
            await adminPool?.end();
        }
    }, 30_000);

    return {
        get dbDsn() { return dbDsn; },
        roleDsn, rolePool, bootstrapRoles, migrate,
        onCleanup: (cleanup: () => Promise<void>) => { cleanups.push(cleanup); },
    };
}
