// Seed idempotente da Organização e dos perfis iniciais (Story 11.2, AD-10).
// Roda como crm_ops, pelo humano: `node db/seed/seed.ts` (Node 24 remove os tipos).
// Dados reais ficam fora do repositório (SEED_FILE ou variáveis de ambiente).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { z } from 'zod';

const seedSchema = z.strictObject({
    organization: z.strictObject({
        name: z.string().trim().min(1).max(200),
        slug: z.string().trim().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(100).optional(),
    }),
    users: z.array(z.strictObject({
        name: z.string().trim().min(1).max(200),
        email: z.string().trim().min(3).max(320).regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/).transform((value) => value.toLowerCase()),
        role: z.enum(['admin', 'vendedor', 'operacoes']),
    })).min(1).max(50),
}).refine((seed) => seed.users.some((user) => user.role === 'admin'), { message: 'Informe ao menos um Admin.' })
    .refine((seed) => new Set(seed.users.map((user) => user.email)).size === seed.users.length, { message: 'E-mails repetidos.' });

export type SeedConfig = z.input<typeof seedSchema>;
export interface SeedResult { organizationCreated: boolean; profilesCreated: number; profilesExisting: number }

const slugify = (name: string) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'organizacao';

/** Valida tudo antes de gravar e grava em uma só transação. Perfis existentes não são alterados. */
export async function seedOrganization(pool: pg.Pool, input: unknown): Promise<SeedResult> {
    const parsed = seedSchema.safeParse(input);
    if (!parsed.success) throw new Error(`SEED_INVALID: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`);
    const { organization, users } = parsed.data;
    const slug = organization.slug ?? slugify(organization.name);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const created = await client.query<{ id: string }>(
            'INSERT INTO organizations (name, slug) VALUES ($1, $2) ON CONFLICT (slug) DO NOTHING RETURNING id', [organization.name, slug]);
        const organizationId = created.rows[0]?.id
            ?? (await client.query<{ id: string }>('SELECT id FROM organizations WHERE slug = $1', [slug])).rows[0].id;
        let profilesCreated = 0;
        for (const user of users) {
            const inserted = await client.query(
                `INSERT INTO profiles (organization_id, name, email, role) VALUES ($1, $2, $3, $4)
                 ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, [organizationId, user.name, user.email, user.role]);
            profilesCreated += inserted.rowCount ?? 0;
        }
        await client.query('COMMIT');
        return { organizationCreated: created.rows.length > 0, profilesCreated, profilesExisting: users.length - profilesCreated };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export function loadSeedConfig(env: NodeJS.ProcessEnv): unknown {
    if (env.SEED_FILE) return JSON.parse(readFileSync(env.SEED_FILE, 'utf8'));
    if (env.SEED_ORGANIZATION_NAME && env.SEED_USERS_JSON) {
        return { organization: { name: env.SEED_ORGANIZATION_NAME }, users: JSON.parse(env.SEED_USERS_JSON) };
    }
    throw new Error('SEED_SOURCE_MISSING: informe SEED_FILE ou SEED_ORGANIZATION_NAME e SEED_USERS_JSON.');
}

export function assertSeedTarget(databaseUrl: string | undefined, env: NodeJS.ProcessEnv): string {
    if (!databaseUrl) throw new Error('SEED_DATABASE_URL_MISSING');
    const { hostname, username } = new URL(databaseUrl);
    if (username !== 'crm_ops') throw new Error('SEED_ROLE_INVALID: o seed roda como crm_ops.');
    const local = ['localhost', '127.0.0.1', '::1', '[::1]'].includes(hostname);
    if (!local && env.SEED_ALLOW_REMOTE !== 'true') throw new Error('SEED_REMOTE_NOT_AUTHORIZED: defina SEED_ALLOW_REMOTE=true.');
    return databaseUrl;
}

async function main() {
    const pool = new pg.Pool({ connectionString: assertSeedTarget(process.env.SEED_DATABASE_URL, process.env) });
    try {
        console.log(JSON.stringify({ status: 'PASS', ...await seedOrganization(pool, loadSeedConfig(process.env)) }));
    } finally {
        await pool.end();
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch((error: unknown) => {
        console.error(error instanceof Error ? error.message.split(':')[0] : 'SEED_FAILED');
        process.exitCode = 1;
    });
}
