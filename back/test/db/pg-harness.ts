import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { Pool, type PoolClient } from 'pg';
import { afterAll, beforeAll } from 'vitest';
import { trackPool } from './pool-lifecycle';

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
/** crm_public has no login since 13.1: tests reach it with SET ROLE instead. */
type LoginRole = Exclude<DatabaseRole, 'crm_public'>;

export function runPsql(dsn: string, args: string[]): void {
    execFileSync('psql', [dsn, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
        encoding: 'utf-8', timeout: 30_000, stdio: ['pipe', 'pipe', 'pipe'],
    });
}

/** Each suite owns a disposable DB. A session lock serializes the bootstrap of
 * cluster-wide roles, whose random passwords must not race across test files. */
export function useFoundationDatabase() {
    const dbName = `crm_found_${randomBytes(6).toString('hex')}`;
    const passwords: Record<LoginRole, string> = {
        crm_migrator: randomBytes(24).toString('hex'),
        crm_app: randomBytes(24).toString('hex'),
        crm_ops: randomBytes(24).toString('hex'),
        crm_backup: randomBytes(24).toString('hex'),
    };
    const pools = new Map<Pool, () => Promise<void>>();
    const cleanups: Array<() => Promise<void>> = [];
    let adminPool: Pool | undefined;
    let control: PoolClient | undefined;
    let dbDsn: string;
    let created = false;

    function registerPool(pool: Pool): void {
        // The control pool connects to the base database and must remain open
        // for DROP DATABASE and advisory unlock; it is closed in finally.
        if (pool !== adminPool) pools.set(pool, trackPool(pool));
    }

    function roleDsn(role: LoginRole): string {
        const url = new URL(dbDsn);
        url.username = role;
        url.password = passwords[role];
        return url.toString();
    }

    function rolePool(role?: DatabaseRole, max = 5): Pool {
        if (role === 'crm_public') {
            // Connects as the admin and assumes the role on every connection: it still has zero access.
            const pool = new Pool({ connectionString: dbDsn, max });
            pool.on('connect', (client) => { void client.query('SET ROLE crm_public'); });
            registerPool(pool);
            return pool;
        }
        const pool = new Pool({ connectionString: role ? roleDsn(role) : dbDsn, max });
        registerPool(pool);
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
        trackPool(adminPool);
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
            const cleanupResults = await Promise.allSettled(cleanups.map((cleanup) => Promise.resolve().then(cleanup)));
            const poolResults = await Promise.allSettled([...pools.values()].map((close) => close()));
            const failures = [...cleanupResults, ...poolResults].filter((result) => result.status === 'rejected');
            if (failures.length) throw new AggregateError(failures.map((failure) => failure.reason), 'Foundation cleanup failed');
            // A genuinely leaked connection must fail cleanup, never be killed
            // and hidden by FORCE. All tracked physical clients have ended.
            if (created) await control?.query(`DROP DATABASE ${dbName}`);
        } finally {
            if (control) {
                await control.query('SELECT pg_advisory_unlock(320032)');
                control.release();
            }
            if (adminPool) await trackPool(adminPool)();
        }
    }, 30_000);

    return {
        get dbDsn() { return dbDsn; },
        roleDsn, rolePool, bootstrapRoles, migrate, registerPool,
        onCleanup: (cleanup: () => Promise<void>) => { cleanups.push(cleanup); },
    };
}
