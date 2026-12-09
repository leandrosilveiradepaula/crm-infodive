import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(__dirname, '../..');
const BOOTSTRAP_ROLES_SQL = resolve(REPO_ROOT, 'back/db/bootstrap-roles.sql');
const ALLOWED_LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);
const IDENTIFIER_REGEX = /^[a-z_][a-z0-9_]*$/;

function validateLocalDsn(rawDsn: string): URL {
    let parsed: URL;
    try {
        parsed = new URL(rawDsn);
    } catch {
        throw new Error('CRM_FOUNDATION_PG_UNSAFE_TARGET: invalid PostgreSQL DSN');
    }

    if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
        throw new Error(`CRM_FOUNDATION_PG_UNSAFE_TARGET: unsupported protocol "${parsed.protocol}"`);
    }

    if (!ALLOWED_LOCAL_HOSTS.has(parsed.hostname.toLowerCase())) {
        throw new Error(
            `CRM_FOUNDATION_PG_UNSAFE_TARGET: refusing non-local host "${parsed.hostname}"`,
        );
    }

    if (!parsed.pathname || parsed.pathname === '/') {
        throw new Error('CRM_FOUNDATION_PG_UNSAFE_TARGET: DSN must include a database name');
    }

    return parsed;
}

function resolveFoundationPgDsn(): string | null {
    const raw = process.env.CRM_FOUNDATION_PG_DSN?.trim();
    const required = process.env.CRM_FOUNDATION_PG_REQUIRED === 'true';

    if (!raw) {
        if (required) {
            throw new Error(
                'CRM_FOUNDATION_PG_REQUIRED: CRM_FOUNDATION_PG_DSN must be set when CRM_FOUNDATION_PG_REQUIRED=true',
            );
        }
        return null;
    }

    validateLocalDsn(raw);
    return raw;
}

function runPsql(dsn: string, args: string[], input?: string): string {
    return execFileSync('psql', [dsn, '-X', '-q', '-v', 'ON_ERROR_STOP=1', ...args], {
        input,
        encoding: 'utf-8',
        timeout: 30_000,
        stdio: ['pipe', 'pipe', 'pipe'],
    });
}

function buildRoleDsn(baseDbUrl: URL, role: string, password: string): string {
    const roleUrl = new URL(baseDbUrl.toString());
    roleUrl.username = role;
    roleUrl.password = password;
    return roleUrl.toString();
}

const pgDsn = resolveFoundationPgDsn();

describe.skipIf(!pgDsn)('database foundation integration (PostgreSQL 18.7, Story 3.1)', () => {
    const dbName = `crm_found_${randomBytes(6).toString('hex')}`;
    const passwords = {
        crm_migrator: `mig_${randomBytes(12).toString('hex')}`,
        crm_app: `app_${randomBytes(12).toString('hex')}`,
        crm_public: `pub_${randomBytes(12).toString('hex')}`,
        crm_ops: `ops_${randomBytes(12).toString('hex')}`,
        crm_backup: `bak_${randomBytes(12).toString('hex')}`,
    };

    let dbUrl: URL;
    let dbDsn: string;

    function runBootstrapRoles(): void {
        runPsql(dbDsn, [
            '-v', `crm_migrator_password=${passwords.crm_migrator}`,
            '-v', `crm_app_password=${passwords.crm_app}`,
            '-v', `crm_public_password=${passwords.crm_public}`,
            '-v', `crm_ops_password=${passwords.crm_ops}`,
            '-v', `crm_backup_password=${passwords.crm_backup}`,
            '-f', BOOTSTRAP_ROLES_SQL,
        ]);
    }

    function runDbMigrate(): void {
        const migratorDsn = buildRoleDsn(dbUrl, 'crm_migrator', passwords.crm_migrator);
        const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        const result = spawnSync(npmCmd, ['run', 'db:migrate'], {
            cwd: REPO_ROOT,
            env: {
                ...process.env,
                DATABASE_URL_MIGRATOR: migratorDsn,
            },
            encoding: 'utf-8',
            timeout: 60_000,
        });
        if (result.status !== 0) {
            throw new Error(
                `npm run db:migrate failed (exit ${String(result.status)}):\n${result.stderr}\n${result.stdout}`,
            );
        }
    }

    beforeAll(() => {
        if (!pgDsn) {
            throw new Error('CRM_FOUNDATION_PG_REQUIRED: missing DSN');
        }
        if (!IDENTIFIER_REGEX.test(dbName)) {
            throw new Error(`Invalid database name: ${dbName}`);
        }
        const parsedAdmin = validateLocalDsn(pgDsn);
        dbUrl = new URL(parsedAdmin.toString());
        dbUrl.pathname = `/${dbName}`;
        dbDsn = dbUrl.toString();

        runPsql(pgDsn, ['-t', '-A'], `CREATE DATABASE ${dbName};`);
    }, 60_000);

    afterAll(() => {
        if (!pgDsn) return;
        runPsql(pgDsn, ['-t', '-A'], `DROP DATABASE IF EXISTS ${dbName} WITH (FORCE);`);
    }, 30_000);

    it('rejects bootstrap-roles.sql when password variables are not passed via psql -v', () => {
        const result = spawnSync(
            'psql',
            [dbDsn, '-X', '-v', 'ON_ERROR_STOP=1', '-f', BOOTSTRAP_ROLES_SQL],
            { encoding: 'utf-8', timeout: 15_000 },
        );
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CRM_BOOTSTRAP_MISSING_VAR');
    });

    it('bootstraps the 5 AD-5 roles idempotently and applies Drizzle migrations cleanly', async () => {
        runBootstrapRoles();
        // Idempotency check on bootstrap-roles.sql
        runBootstrapRoles();

        // Apply Drizzle migrations as crm_migrator and verify idempotency
        runDbMigrate();
        runDbMigrate();

        const adminPool = new Pool({ connectionString: dbDsn });
        try {
            const rolesResult = await adminPool.query<{
                rolname: string;
                rolcanlogin: boolean;
                rolsuper: boolean;
                rolcreatedb: boolean;
                rolcreaterole: boolean;
                rolinherit: boolean;
                rolbypassrls: boolean;
            }>(`
                SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolinherit, rolbypassrls
                FROM pg_roles
                WHERE rolname IN ('crm_migrator', 'crm_app', 'crm_public', 'crm_ops', 'crm_backup')
                ORDER BY rolname
            `);

            expect(rolesResult.rows).toEqual([
                {
                    rolname: 'crm_app',
                    rolcanlogin: true,
                    rolsuper: false,
                    rolcreatedb: false,
                    rolcreaterole: false,
                    rolinherit: false,
                    rolbypassrls: false,
                },
                {
                    rolname: 'crm_backup',
                    rolcanlogin: true,
                    rolsuper: false,
                    rolcreatedb: false,
                    rolcreaterole: false,
                    rolinherit: false,
                    rolbypassrls: true,
                },
                {
                    rolname: 'crm_migrator',
                    rolcanlogin: true,
                    rolsuper: false,
                    rolcreatedb: false,
                    rolcreaterole: false,
                    rolinherit: false,
                    rolbypassrls: false,
                },
                {
                    rolname: 'crm_ops',
                    rolcanlogin: true,
                    rolsuper: false,
                    rolcreatedb: false,
                    rolcreaterole: false,
                    rolinherit: false,
                    rolbypassrls: true,
                },
                {
                    rolname: 'crm_public',
                    rolcanlogin: true,
                    rolsuper: false,
                    rolcreatedb: false,
                    rolcreaterole: false,
                    rolinherit: false,
                    rolbypassrls: false,
                },
            ]);

            const tableResult = await adminPool.query<{ table_name: string }>(`
                SELECT table_name
                FROM information_schema.tables
                WHERE table_schema = 'public' AND table_name = 'organizations'
            `);
            expect(tableResult.rows).toEqual([{ table_name: 'organizations' }]);

            const columnsResult = await adminPool.query<{
                column_name: string;
                data_type: string;
                is_nullable: string;
            }>(`
                SELECT column_name, data_type, is_nullable
                FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'organizations'
                ORDER BY ordinal_position
            `);
            expect(columnsResult.rows).toEqual([
                { column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
                { column_name: 'name', data_type: 'text', is_nullable: 'NO' },
                { column_name: 'slug', data_type: 'text', is_nullable: 'NO' },
                { column_name: 'created_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
                { column_name: 'updated_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
            ]);

            const rlsResult = await adminPool.query<{
                owner: string;
                relrowsecurity: boolean;
                relforcerowsecurity: boolean;
            }>(`
                SELECT pg_get_userbyid(c.relowner) AS owner, c.relrowsecurity, c.relforcerowsecurity
                FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = 'public' AND c.relname = 'organizations'
            `);
            expect(rlsResult.rows).toEqual([
                {
                    owner: 'crm_migrator',
                    relrowsecurity: true,
                    relforcerowsecurity: true,
                },
            ]);
        } finally {
            await adminPool.end();
        }
    });

    it('enforces RLS and least-privilege grants across crm_ops, crm_app, crm_public, and crm_backup', async () => {
        const orgA = randomUUID();
        const orgB = randomUUID();

        const opsPool = new Pool({ connectionString: buildRoleDsn(dbUrl, 'crm_ops', passwords.crm_ops) });
        const appPool = new Pool({ connectionString: buildRoleDsn(dbUrl, 'crm_app', passwords.crm_app) });
        const publicPool = new Pool({ connectionString: buildRoleDsn(dbUrl, 'crm_public', passwords.crm_public) });
        const backupPool = new Pool({ connectionString: buildRoleDsn(dbUrl, 'crm_backup', passwords.crm_backup) });

        try {
            await opsPool.query(
                `INSERT INTO public.organizations (id, name, slug) VALUES ($1, 'Synthetic Org A', $2), ($3, 'Synthetic Org B', $4)`,
                [orgA, `org-a-${orgA.slice(0, 8)}`, orgB, `org-b-${orgB.slice(0, 8)}`],
            );

            // crm_app without app.organization_id sees zero rows
            const withoutContext = await appPool.query<{ id: string }>('SELECT id FROM public.organizations');
            expect(withoutContext.rows).toEqual([]);

            // crm_app with transaction-local organization context sees only its own organization
            const client = await appPool.connect();
            try {
                await client.query('BEGIN');
                await client.query(`SELECT set_config('app.organization_id', $1, true)`, [orgA]);
                const scopedRows = await client.query<{ id: string }>('SELECT id FROM public.organizations');
                expect(scopedRows.rows).toEqual([{ id: orgA }]);
                await client.query('COMMIT');
            } finally {
                client.release();
            }

            // crm_app cannot execute DDL
            await expect(
                appPool.query('CREATE TABLE public.forbidden_ddl (id uuid PRIMARY KEY)'),
            ).rejects.toMatchObject({ code: '42501' });

            // crm_public has no table access to organizations
            await expect(publicPool.query('SELECT id FROM public.organizations')).rejects.toMatchObject({
                code: '42501',
            });

            // crm_backup can read all organizations (for pg_dump) and cannot mutate
            const backupRows = await backupPool.query<{ id: string }>(
                'SELECT id FROM public.organizations ORDER BY id',
            );
            expect(backupRows.rows.map((r) => r.id).sort()).toEqual([orgA, orgB].sort());

            await expect(
                backupPool.query('DELETE FROM public.organizations WHERE id = $1', [orgA]),
            ).rejects.toMatchObject({ code: '42501' });
        } finally {
            await Promise.all([opsPool.end(), appPool.end(), publicPool.end(), backupPool.end()]);
        }
    });

    it('exposes no db:push script in root or back workspace', () => {
        const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';
        const rootPush = spawnSync(npmCmd, ['run', 'db:push'], {
            cwd: REPO_ROOT,
            encoding: 'utf-8',
            timeout: 15_000,
        });
        expect(rootPush.status).not.toBe(0);
        expect(rootPush.stderr).toContain('Missing script: "db:push"');

        const backPush = spawnSync(npmCmd, ['--workspace=back', 'run', 'db:push'], {
            cwd: REPO_ROOT,
            encoding: 'utf-8',
            timeout: 15_000,
        });
        expect(backPush.status).not.toBe(0);
        expect(backPush.stderr).toContain('Missing script: "db:push"');
    });
});
