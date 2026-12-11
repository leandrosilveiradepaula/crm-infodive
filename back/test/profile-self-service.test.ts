import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ requireRequestActor: vi.fn() }));
vi.mock('../src/lib/request-actor', () => ({ requireRequestActor: mocked.requireRequestActor }));

import { themePreferenceSchema } from '../src/contracts/profile-self-service';
import { getUserTheme } from '../src/services/ThemeService';

describe('theme preference contract and default', () => {
    beforeEach(() => {
        vi.resetAllMocks();
    });

    it('accepts only light and dark', () => {
        expect(themePreferenceSchema.safeParse('dark').success).toBe(true);
        expect(themePreferenceSchema.safeParse('light').success).toBe(true);
        expect(themePreferenceSchema.safeParse('system').success).toBe(false);
    });

    it('reads light when no session actor exists, so the root layout still renders', async () => {
        mocked.requireRequestActor.mockRejectedValue(new Error('no session'));
        await expect(getUserTheme()).resolves.toBe('light');
    });
});
