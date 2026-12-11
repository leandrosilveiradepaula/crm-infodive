import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BOOTSTRAP_ROLES_SQL, pgDsn, REPO_ROOT, useFoundationDatabase } from './pg-harness';

describe.skipIf(!pgDsn)('database foundation integration (PostgreSQL 18.7, Story 3.1)', () => {
    const database = useFoundationDatabase();

    it('rejects bootstrap-roles.sql when password variables are not passed via psql -v', () => {
        const result = spawnSync(
            'psql',
            [database.dbDsn, '-X', '-v', 'ON_ERROR_STOP=1', '-f', BOOTSTRAP_ROLES_SQL],
            { encoding: 'utf-8', timeout: 15_000 },
        );
        expect(result.status).not.toBe(0);
        expect(result.stderr).toContain('CRM_BOOTSTRAP_MISSING_VAR');
    });

    it('bootstraps the 5 AD-5 roles idempotently and applies Drizzle migrations cleanly', async () => {
        database.bootstrapRoles();
        // Idempotency check on bootstrap-roles.sql
        database.bootstrapRoles();

        // Apply Drizzle migrations as crm_migrator and verify idempotency
        database.migrate();
        database.migrate();

        const adminPool = database.rolePool();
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
                    rolcanlogin: false,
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
            expect(columnsResult.rows).toEqual(expect.arrayContaining([
                { column_name: 'id', data_type: 'uuid', is_nullable: 'NO' },
                { column_name: 'name', data_type: 'text', is_nullable: 'NO' },
                { column_name: 'slug', data_type: 'text', is_nullable: 'NO' },
                { column_name: 'created_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
                { column_name: 'updated_at', data_type: 'timestamp with time zone', is_nullable: 'NO' },
            ]));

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

        const opsPool = database.rolePool('crm_ops');
        const appPool = database.rolePool('crm_app');
        const publicPool = database.rolePool('crm_public');
        const backupPool = database.rolePool('crm_backup');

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
