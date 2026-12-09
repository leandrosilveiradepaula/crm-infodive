import { describe, expect, it } from 'vitest';
import { createActorDatabase } from '../../src/db/actor';
import { EnvValidationError } from '../../src/lib/env';

describe('new database initialization', () => {
    it('validates the environment when creating the pool', () => {
        expect(() => createActorDatabase({ env: {} })).toThrow(EnvValidationError);
        expect(() => createActorDatabase({ env: { DATABASE_URL: 'invalid' } })).toThrow(EnvValidationError);
        expect(() => createActorDatabase({ env: { DATABASE_URL: 'https://example.invalid' } })).toThrow(EnvValidationError);
    });
});
