import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BOOTSTRAP_ROLES_SQL, pgDsn, useFoundationDatabase } from './pg-harness';

const roles = ['crm_migrator', 'crm_app', 'crm_public', 'crm_ops', 'crm_backup'] as const;

function createPasswords(): Record<string, string> {
    return Object.fromEntries(roles.map((role) => [role, randomBytes(24).toString('hex')]));
}

describe.skipIf(!pgDsn)('bootstrap role password confidentiality', () => {
    const database = useFoundationDatabase();

    function bootstrap(passwords: Record<string, string>, setup: string[] = []) {
        const variables = Object.entries(passwords).flatMap(([role, password]) => ['-v', `${role}_password=${password}`]);
        return spawnSync('psql', [
            database.dbDsn, '-X', '-v', 'ON_ERROR_STOP=1', ...variables, ...setup, '-f', BOOTSTRAP_ROLES_SQL,
        ], { encoding: 'utf-8', timeout: 15_000 });
    }

    function expectNoPasswords(stdout: string, stderr: string, passwords: Record<string, string>) {
        // Boolean assertions keep even a regression from printing synthetic credentials in test reports.
        for (const password of Object.values(passwords)) {
            expect(stdout.includes(password)).toBe(false);
            expect(stderr.includes(password)).toBe(false);
        }
    }

    it('keeps all five passwords out of stdout and stderr on success', () => {
        const passwords = createPasswords();
        try {
            const result = bootstrap(passwords);
            expect(result.status).toBe(0);
            expectNoPasswords(result.stdout, result.stderr, passwords);
        } finally {
            database.bootstrapRoles();
        }
    });

    it('sanitizes a role command failure inside the DO block', async () => {
        const passwords = createPasswords();
        const admin = database.rolePool();
        try {
            // Bootstrap demotes this session's role, so its next ALTER ROLE fails inside EXECUTE.
            await admin.query('ALTER ROLE crm_migrator SUPERUSER');
            const result = bootstrap(passwords, ['-c', 'SET ROLE crm_migrator']);
            expect(result.status).toBe(3);
            expectNoPasswords(result.stdout, result.stderr, passwords);
            expect(result.stderr.includes('CRM_BOOTSTRAP_ROLE_FAILED')).toBe(true);
            expect(result.stderr.includes('crm_app')).toBe(true);
            expect(result.stderr.includes('42501')).toBe(true);
        } finally {
            database.bootstrapRoles();
            await admin.end();
        }
    });
});
