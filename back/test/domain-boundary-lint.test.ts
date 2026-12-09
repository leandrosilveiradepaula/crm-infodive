import { resolve } from 'node:path';
import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const BACK_DIR = resolve(__dirname, '..');
const ESLINT_CONFIG_FILE = resolve(BACK_DIR, 'eslint.config.mjs');

async function lintDomainFixture(source: string, relativePath = 'src/domain/pricing/fixture.ts') {
    const eslint = new ESLint({
        cwd: BACK_DIR,
        overrideConfigFile: ESLINT_CONFIG_FILE,
    });
    const results = await eslint.lintText(source, {
        filePath: resolve(BACK_DIR, relativePath),
    });
    return results[0]?.messages ?? [];
}

describe('ESLint boundary for back/src/domain/ (AD-1, Story 3.6)', () => {
    it('allows pure domain code importing contracts, sibling domain modules, and pure libraries', async () => {
        const allowedSource = [
            "import { z } from 'zod';",
            "import type { RpcEnvelope } from '@crm/back/contracts/api-rpc';",
            "import { roundCents } from './rounding';",
            '',
            'export const moneySchema = z.number().int();',
            '',
            'export function computeSampleTotal(unitCents: number, qty: number): number {',
            '    return roundCents(unitCents * qty);',
            '}',
            '',
            'export type SampleEnvelope = RpcEnvelope<number>;',
            '',
        ].join('\n');

        const messages = await lintDomainFixture(allowedSource);
        const errors = messages.filter((msg) => msg.severity === 2);
        expect(errors).toEqual([]);
    });

    it.each([
        ['relative repository import', "import { findActor } from '../../repositories/actor-repository';\nexport const x = findActor;\n"],
        ['alias repository import', "import { findActor } from '@crm/back/repositories/actor-repository';\nexport const x = findActor;\n"],
        ['relative db import', "import { withActor } from '../../db/with-actor';\nexport const x = withActor;\n"],
        ['pg driver import', "import { Pool } from 'pg';\nexport const x = Pool;\n"],
        ['drizzle-orm import', "import { eq } from 'drizzle-orm';\nexport const x = eq;\n"],
        ['drizzle-orm subpath import', "import { pgTable } from 'drizzle-orm/pg-core';\nexport const x = pgTable;\n"],
        ['@supabase/* import', "import { createClient } from '@supabase/supabase-js';\nexport const x = createClient;\n"],
        ['next import', "import { NextResponse } from 'next/server';\nexport const x = NextResponse;\n"],
        ['react import', "import { useState } from 'react';\nexport const x = useState;\n"],
        ['react-dom import', "import { createPortal } from 'react-dom';\nexport const x = createPortal;\n"],
    ])('blocks %s inside back/src/domain/', async (_label, fixtureSource) => {
        const messages = await lintDomainFixture(fixtureSource);
        const restrictionErrors = messages.filter(
            (msg) => msg.severity === 2 && msg.ruleId === 'no-restricted-imports',
        );
        expect(restrictionErrors.length).toBeGreaterThanOrEqual(1);
    });
});
