import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
    DEFAULT_MIGRATIONS_DIR,
    findDuplicateMigrationVersionsInDir,
} from './schema-guards';

const tempDirs: string[] = [];

function createSyntheticMigrationsDir(
    sqlFiles: readonly string[],
    journalEntries: ReadonlyArray<{ idx: number; version?: string; when: number; tag: string }>,
): string {
    const dir = mkdtempSync(join(tmpdir(), 'crm-migration-versions-'));
    tempDirs.push(dir);
    mkdirSync(join(dir, 'meta'), { recursive: true });

    for (const fileName of sqlFiles) {
        writeFileSync(join(dir, fileName), '-- synthetic migration\n', 'utf-8');
    }

    writeFileSync(
        join(dir, 'meta', '_journal.json'),
        JSON.stringify(
            {
                version: '7',
                dialect: 'postgresql',
                entries: journalEntries.map((entry) => ({
                    idx: entry.idx,
                    version: entry.version ?? '7',
                    when: entry.when,
                    tag: entry.tag,
                    breakpoints: true,
                })),
            },
            null,
            2,
        ),
        'utf-8',
    );

    return dir;
}

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        if (dir) {
            rmSync(dir, { recursive: true, force: true });
        }
    }
});

describe('migration version uniqueness guard (Story 3.6)', () => {
    it('passes for the real Drizzle migrations directory', () => {
        expect(findDuplicateMigrationVersionsInDir(DEFAULT_MIGRATIONS_DIR)).toEqual([]);
    });

    it('passes for a clean synthetic migrations directory', () => {
        const dir = createSyntheticMigrationsDir(
            ['0000_init.sql', '0001_second.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 1, when: 1700000001000, tag: '0001_second' },
            ],
        );

        expect(findDuplicateMigrationVersionsInDir(dir)).toEqual([]);
    });

    it('fails when two .sql migration files share the same numeric prefix', () => {
        const dir = createSyntheticMigrationsDir(
            ['0000_init.sql', '0001_alpha.sql', '0001_beta.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 1, when: 1700000001000, tag: '0001_alpha' },
            ],
        );

        const violations = findDuplicateMigrationVersionsInDir(dir);
        expect(violations.some((msg) => msg.includes('prefixo 0001'))).toBe(true);
    });

    it('fails when _journal.json contains duplicate idx, tag, numeric prefix, or when', () => {
        const dupIdxDir = createSyntheticMigrationsDir(
            ['0000_init.sql', '0001_second.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 0, when: 1700000001000, tag: '0001_second' },
            ],
        );
        expect(
            findDuplicateMigrationVersionsInDir(dupIdxDir).some((msg) => msg.includes('idx=0')),
        ).toBe(true);

        const dupTagDir = createSyntheticMigrationsDir(
            ['0000_init.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 1, when: 1700000001000, tag: '0000_init' },
            ],
        );
        const dupTagViolations = findDuplicateMigrationVersionsInDir(dupTagDir);
        expect(dupTagViolations.some((msg) => msg.includes('Tag duplicada'))).toBe(true);
        expect(dupTagViolations.some((msg) => msg.includes('prefixo 0000'))).toBe(true);

        const dupPrefixDir = createSyntheticMigrationsDir(
            ['0000_init.sql', '0001_alpha.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 1, when: 1700000001000, tag: '0001_alpha' },
                { idx: 2, when: 1700000002000, tag: '0001_beta' },
            ],
        );
        expect(
            findDuplicateMigrationVersionsInDir(dupPrefixDir).some((msg) =>
                msg.includes('prefixo 0001'),
            ),
        ).toBe(true);

        const dupWhenDir = createSyntheticMigrationsDir(
            ['0000_init.sql', '0001_second.sql'],
            [
                { idx: 0, when: 1700000000000, tag: '0000_init' },
                { idx: 1, when: 1700000000000, tag: '0001_second' },
            ],
        );
        expect(
            findDuplicateMigrationVersionsInDir(dupWhenDir).some((msg) =>
                msg.includes('when=1700000000000'),
            ),
        ).toBe(true);
    });
});
