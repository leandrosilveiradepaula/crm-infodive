import { config as loadDotenv } from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'drizzle-kit';
import { parseMigratorEnv } from './src/lib/env';

const configDir = dirname(fileURLToPath(import.meta.url));
loadDotenv({ path: resolve(configDir, '../.env'), quiet: true });
loadDotenv({ path: resolve(configDir, '.env'), quiet: true });

const isGenerateCommand = process.argv.includes('generate');

function resolveMigratorUrl(): string {
    if (isGenerateCommand && !process.env.DATABASE_URL_MIGRATOR) {
        return 'postgresql://crm_migrator:placeholder@127.0.0.1:5432/crm_infodive';
    }
    return parseMigratorEnv(process.env).DATABASE_URL_MIGRATOR;
}

export default defineConfig({
    schema: './src/db/schema/index.ts',
    out: './db/migrations',
    dialect: 'postgresql',
    strict: true,
    verbose: true,
    migrations: {
        table: '__drizzle_migrations',
        schema: 'drizzle',
    },
    dbCredentials: {
        url: resolveMigratorUrl(),
    },
});
