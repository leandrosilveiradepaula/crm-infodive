import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CrmApiError } from '../src/contracts/api-rpc';
import type { Actor } from '../src/db/actor';

const mocked = vi.hoisted(() => ({
  requireRequestActor: vi.fn<() => Promise<Actor>>(),
}));

vi.mock('../src/lib/request-actor', () => ({
  requireRequestActor: mocked.requireRequestActor,
}));

import { requireSessionContext, requireUserId } from '../src/lib/auth-server';

const USER = '11111111-1111-4111-8111-111111111111';
const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeActor(overrides: Partial<{ userId: string; organizationId: string; role: Actor['role'] }> = {}): Actor {
  return Object.freeze({
    userId: overrides.userId ?? USER,
    organizationId: overrides.organizationId ?? ORG,
    role: overrides.role ?? 'vendedor',
  }) as Actor;
}

describe('server-side CRM tenant boundary (Better Auth + requireRequestActor)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocked.requireRequestActor.mockResolvedValue(makeActor());
  });

  it('always resolves userId and organizationId from requireRequestActor', async () => {
    const actual = await requireSessionContext();
    expect(actual).toEqual({ userId: USER, organizationId: ORG });
    expect(mocked.requireRequestActor).toHaveBeenCalledTimes(1);
  });

  it('fails closed with CRM_UNAUTHENTICATED when requireRequestActor rejects', async () => {
    mocked.requireRequestActor.mockRejectedValue(new CrmApiError('CRM_UNAUTHENTICATED'));
    await expect(requireSessionContext()).rejects.toMatchObject({
      code: 'CRM_UNAUTHENTICATED',
      status: 401,
    });
    await expect(requireUserId()).rejects.toMatchObject({
      code: 'CRM_UNAUTHENTICATED',
      status: 401,
    });
  });

  it('returns the live actor userId without trusting X-User-Id headers', async () => {
    expect(await requireUserId()).toBe(USER);
    expect(mocked.requireRequestActor).toHaveBeenCalledTimes(1);
  });
});
