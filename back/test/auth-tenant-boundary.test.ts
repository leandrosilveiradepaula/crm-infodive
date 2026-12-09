import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  getSession: vi.fn(),
  createAdminClient: vi.fn(),
}));

vi.mock('../src/lib/session', () => ({ getSession: mocked.getSession }));
vi.mock('../src/lib/supabase/admin', () => ({ createAdminClient: mocked.createAdminClient }));

import { requireSessionContext, requireUserId } from '../src/lib/auth-server';
import { runWithRequestContext, type BackendRequestContext } from '../src/lib/request-context';

const USER = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function withUserHeader<T>(userIdHeader: string | undefined, fn: () => T): T {
  const ctx: BackendRequestContext = {
    getCookie: () => undefined,
    setCookie: () => {},
    deleteCookie: () => {},
    getAllCookies: () => [],
    getHeader: (name: string) => (name === 'X-User-Id' ? userIdHeader : undefined),
  };
  return runWithRequestContext(ctx, fn);
}

function profileResult(profile: unknown, error: unknown = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: profile, error });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  mocked.createAdminClient.mockReturnValue({ from });
  return { from, select, eq, maybeSingle };
}

describe('server-side CRM tenant boundary', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.getSession.mockResolvedValue({
      isLoggedIn: true, userId: USER,
      organizationId: OTHER, // stale or hostile session tenant
    });
    profileResult({ status: 'active', organization_id: ORG });
  });

  it('always resolves from the server profile, not cached session organization', async () => {
    const actual = await requireSessionContext();
    expect(actual).toEqual({ userId: USER, organizationId: ORG });
    expect(mocked.createAdminClient).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ status: 'inactive', organization_id: ORG }, null],
    [{ status: 'active', organization_id: null }, null],
    [{ status: 'active', organization_id: OTHER + 'x' }, null],
    [null, null],
    [null, { message: 'db down' }],
  ])('denies revoked, missing, malformed and unavailable profile %#', async (profile, error) => {
    profileResult(profile, error);
    await expect(requireSessionContext()).rejects.toThrow('Unauthorized');
    await expect(requireSessionContext()).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
  });

  it('denies stale signed session if no authenticated user exists', async () => {
    mocked.getSession.mockResolvedValue({ isLoggedIn: false, userId: USER, organizationId: ORG });
    await expect(requireSessionContext()).rejects.toThrow('Unauthorized');
    expect(mocked.createAdminClient).not.toHaveBeenCalled();
  });

  it('denies a forged middleware identity even with a valid profile', async () => {
    await expect(withUserHeader(OTHER, () => requireUserId())).rejects.toThrow('Invalid user header');
    await expect(withUserHeader(OTHER, () => requireUserId())).rejects.toMatchObject({ code: 'CRM_UNAUTHENTICATED', status: 401 });
  });

  it('denies missing middleware identity; does not accept client-supplied organization', async () => {
    await expect(withUserHeader(undefined, () => requireUserId())).rejects.toThrow('Invalid user header');
  });

  it('requires a matching middleware identity AND an active profile', async () => {
    expect(await withUserHeader(USER, () => requireUserId())).toBe(USER);
    profileResult({ status: 'inactive', organization_id: ORG });
    await expect(withUserHeader(USER, () => requireUserId())).rejects.toThrow('Unauthorized');
  });
});
