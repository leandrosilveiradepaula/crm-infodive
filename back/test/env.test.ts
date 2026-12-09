import { describe, expect, it } from 'vitest';
import {
    EnvValidationError,
    STRUCTURAL_SEED_ENV_KEYS,
    parseBackEnv,
    parseBootstrapRolesEnv,
    parseMigratorEnv,
    parseStorageEnv,
} from '../src/lib/env';

const VALID_MINIMAL_BACK_ENV = {
    DATABASE_URL: 'postgresql://crm_app:synthetic-app-pass@127.0.0.1:5432/crm_infodive',
};

const VALID_FULL_SPINE_ENV = {
    DATABASE_URL: 'postgresql://crm_app:synthetic-app-pass@127.0.0.1:5432/crm_infodive',
    DATABASE_URL_PUBLIC: 'postgresql://crm_public:synthetic-pub-pass@127.0.0.1:5432/crm_infodive',
    DATABASE_URL_MIGRATOR: 'postgresql://crm_migrator:synthetic-mig-pass@127.0.0.1:5432/crm_infodive',
    DATABASE_URL_OPS: 'postgresql://crm_ops:synthetic-ops-pass@127.0.0.1:5432/crm_infodive',
    DATABASE_URL_BACKUP: 'postgresql://crm_backup:synthetic-bak-pass@127.0.0.1:5432/crm_infodive',
    S3_ENDPOINT: 'http://127.0.0.1:9000',
    S3_BUCKET: 'crm-infodive-local',
    S3_ACCESS_KEY_ID: 'synthetic-s3-key',
    S3_SECRET_ACCESS_KEY: 'synthetic-s3-secret',
    S3_REGION: 'us-east-1',
    BETTER_AUTH_SECRET: 'synthetic-better-auth-secret-with-at-least-32-chars',
    BETTER_AUTH_URL: 'http://localhost:3000',
    MS_TENANT_ID: '11111111-2222-4333-8444-555555555555',
    MS_CLIENT_ID: 'synthetic-ms-client-id',
    MS_CLIENT_SECRET: 'synthetic-ms-client-secret',
    TOKEN_ENCRYPTION_KEY: 'synthetic-token-encryption-key-with-32-plus-chars',
    B2_ENDPOINT: 'https://s3.us-west-000.backblazeb2.com',
    B2_BUCKET: 'synthetic-b2-bucket',
    B2_KEY_ID: 'synthetic-b2-key-id',
    B2_APP_KEY: 'synthetic-b2-app-key',
    SEED_FILE: '/tmp/synthetic-seed.json',
};

describe('env schema validation (Story 3.1)', () => {
    it('accepts minimal valid back env without requiring future-story optional variables', () => {
        const parsed = parseBackEnv(VALID_MINIMAL_BACK_ENV);
        expect(parsed.DATABASE_URL).toBe(VALID_MINIMAL_BACK_ENV.DATABASE_URL);
        expect(parsed.BETTER_AUTH_URL).toBeUndefined();
        expect(parsed.MS_TENANT_ID).toBeUndefined();
        expect(parsed.B2_BUCKET).toBeUndefined();
        expect(parsed.SEED_FILE).toBeUndefined();
    });

    it('accepts all 21 Structural Seed variables when valid', () => {
        expect(STRUCTURAL_SEED_ENV_KEYS).toHaveLength(21);
        const parsed = parseBackEnv(VALID_FULL_SPINE_ENV);
        expect(parsed).toEqual(VALID_FULL_SPINE_ENV);
    });

    it('throws clear EnvValidationError when required DATABASE_URL is missing or empty', () => {
        expect(() => parseBackEnv({})).toThrowError(EnvValidationError);

        try {
            parseBackEnv({ DATABASE_URL: '   ' });
            expect.unreachable('should have thrown');
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            const validationError = error as EnvValidationError;
            expect(validationError.context).toBe('back');
            expect(validationError.issues.some((i) => i.variable === 'DATABASE_URL')).toBe(true);
            expect(validationError.message).toContain('DATABASE_URL');
        }
    });

    it('rejects non-postgres URLs without leaking credentials in the error message', () => {
        const secretToken = 'super-secret-synthetic-password-98765';
        try {
            parseBackEnv({
                DATABASE_URL: `http://crm_app:${secretToken}@127.0.0.1:5432/crm_infodive`,
            });
            expect.unreachable('should have thrown');
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            const message = (error as Error).message;
            expect(message).toContain('DATABASE_URL');
            expect(message).not.toContain(secretToken);
        }
    });

    it('validates format of optional Structural Seed variables when present', () => {
        try {
            parseBackEnv({
                ...VALID_MINIMAL_BACK_ENV,
                MS_TENANT_ID: 'common',
                BETTER_AUTH_URL: 'not-a-valid-url',
                BETTER_AUTH_SECRET: 'too-short',
                B2_ENDPOINT: 'ftp://invalid.example.invalid',
            });
            expect.unreachable('should have thrown');
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            const validationError = error as EnvValidationError;
            const failingVars = validationError.issues.map((i) => i.variable);
            expect(failingVars).toContain('MS_TENANT_ID');
            expect(failingVars).toContain('BETTER_AUTH_URL');
            expect(failingVars).toContain('BETTER_AUTH_SECRET');
            expect(failingVars).toContain('B2_ENDPOINT');
        }
    });

    it('treats blank optional env vars as omitted', () => {
        const parsed = parseBackEnv({
            ...VALID_MINIMAL_BACK_ENV,
            MS_TENANT_ID: '',
            BETTER_AUTH_URL: '   ',
            SEED_FILE: '',
        });
        expect(parsed.MS_TENANT_ID).toBeUndefined();
        expect(parsed.BETTER_AUTH_URL).toBeUndefined();
        expect(parsed.SEED_FILE).toBeUndefined();
    });

    it('does not include AI variables in the schema or parsed result', () => {
        const parsed = parseBackEnv({
            ...VALID_MINIMAL_BACK_ENV,
            GEMINI_API_KEY: 'synthetic-ignored',
            CRM_GEMINI_MODEL: 'synthetic-ignored',
            CRM_ALLOW_EXTERNAL_AI_FEATURES: 'false',
        });

        expect('GEMINI_API_KEY' in parsed).toBe(false);
        expect('CRM_GEMINI_MODEL' in parsed).toBe(false);
        expect('CRM_ALLOW_EXTERNAL_AI_FEATURES' in parsed).toBe(false);
        expect(STRUCTURAL_SEED_ENV_KEYS).not.toContain('GEMINI_API_KEY');
    });

    it('validates migrator env context strictly', () => {
        expect(() => parseMigratorEnv({})).toThrowError(EnvValidationError);
        const parsed = parseMigratorEnv({
            DATABASE_URL_MIGRATOR: VALID_FULL_SPINE_ENV.DATABASE_URL_MIGRATOR,
        });
        expect(parsed.DATABASE_URL_MIGRATOR).toBe(VALID_FULL_SPINE_ENV.DATABASE_URL_MIGRATOR);
    });

    it('validates bootstrap roles passwords context strictly', () => {
        try {
            parseBootstrapRolesEnv({
                CRM_MIGRATOR_PASSWORD: 'synthetic-mig-password',
            });
            expect.unreachable('should have thrown');
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            const missing = (error as EnvValidationError).issues.map((i) => i.variable);
            expect(missing).toEqual([
                'CRM_APP_PASSWORD',
                'CRM_PUBLIC_PASSWORD',
                'CRM_OPS_PASSWORD',
                'CRM_BACKUP_PASSWORD',
            ]);
        }

        const parsed = parseBootstrapRolesEnv({
            CRM_MIGRATOR_PASSWORD: 'synthetic-mig-password',
            CRM_APP_PASSWORD: 'synthetic-app-password',
            CRM_PUBLIC_PASSWORD: 'synthetic-pub-password',
            CRM_OPS_PASSWORD: 'synthetic-ops-password',
            CRM_BACKUP_PASSWORD: 'synthetic-bak-password',
        });
        expect(parsed.CRM_APP_PASSWORD).toBe('synthetic-app-password');
    });

    it('validates storage S3 env for MinIO local and Railway Bucket without leaking secrets', () => {
        const minioEnv = parseStorageEnv({
            S3_ENDPOINT: 'http://127.0.0.1:9000',
            S3_BUCKET: 'crm-infodive-local',
            S3_ACCESS_KEY_ID: 'synthetic-minio-key',
            S3_SECRET_ACCESS_KEY: 'synthetic-minio-secret',
            S3_REGION: 'us-east-1',
            S3_FORCE_PATH_STYLE: 'true',
        });
        expect(minioEnv).toEqual({
            S3_ENDPOINT: 'http://127.0.0.1:9000',
            S3_BUCKET: 'crm-infodive-local',
            S3_ACCESS_KEY_ID: 'synthetic-minio-key',
            S3_SECRET_ACCESS_KEY: 'synthetic-minio-secret',
            S3_REGION: 'us-east-1',
            S3_FORCE_PATH_STYLE: true,
        });

        const railwayEnv = parseStorageEnv({
            S3_ENDPOINT: 'https://storage.railway.app',
            S3_BUCKET: 'crm-infodive-prod',
            S3_ACCESS_KEY_ID: 'synthetic-railway-key',
            S3_SECRET_ACCESS_KEY: 'synthetic-railway-secret',
            S3_REGION: 'auto',
        });
        expect(railwayEnv.S3_FORCE_PATH_STYLE).toBe(false);

        const secretInUrl = 'leaked-synthetic-s3-secret-777';
        try {
            parseStorageEnv({
                S3_ENDPOINT: `https://user:${secretInUrl}@storage.example.invalid`,
                S3_BUCKET: 'INVALID_BUCKET',
                S3_ACCESS_KEY_ID: '',
                S3_SECRET_ACCESS_KEY: '   ',
                S3_REGION: 'us-east-1',
                S3_FORCE_PATH_STYLE: 'maybe',
            });
            expect.unreachable('should have thrown');
        } catch (error) {
            expect(error).toBeInstanceOf(EnvValidationError);
            const validationError = error as EnvValidationError;
            expect(validationError.context).toBe('storage');
            expect(validationError.message).not.toContain(secretInUrl);
            const vars = validationError.issues.map((issue) => issue.variable);
            expect(vars).toContain('S3_ENDPOINT');
            expect(vars).toContain('S3_BUCKET');
            expect(vars).toContain('S3_ACCESS_KEY_ID');
            expect(vars).toContain('S3_SECRET_ACCESS_KEY');
            expect(vars).toContain('S3_FORCE_PATH_STYLE');
        }
    });
});
