import { withActor, type Actor } from '../db/actor';
import { isKnownRole, permissionsForRole } from '../domain/permission-matrix';
import { requireRequestActor } from '../lib/request-actor';
import { findProfileById } from '../repositories/profiles-repository';
import type { Profile as DbProfile } from '../db/schema/profiles';

const NO_STORE_HEADERS = { 'Cache-Control': 'private, no-store' };

export interface SessionApiDependencies {
    readonly requestActor?: () => Promise<Actor>;
    readonly loadProfile?: (actor: Actor) => Promise<DbProfile | undefined>;
}

/**
 * Authoritative `/api/auth/me` endpoint backed by Better Auth + `resolve_actor` (FR-2, FR-3, Story 4.2/4.3).
 *
 * Always resolves the active profile and live role from PostgreSQL on every request,
 * returning the FR-3 permission list without client-side caching.
 */
export function createSessionApiHandler(deps: SessionApiDependencies = {}) {
    const requestActor = deps.requestActor ?? requireRequestActor;
    const loadProfile =
        deps.loadProfile
        ?? ((actor: Actor) => withActor(actor, (tx) => findProfileById(tx, actor.userId)));

    return async function handleSession(): Promise<Response> {
        try {
            const actor = await requestActor();
            if (!isKnownRole(actor.role)) {
                return Response.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
            }

            const profile = await loadProfile(actor);
            if (!profile || profile.status !== 'active' || !isKnownRole(profile.role)) {
                return Response.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
            }

            const role = profile.role;
            return Response.json(
                {
                    isLoggedIn: true,
                    userId: actor.userId,
                    profile: {
                        id: profile.id,
                        organization_id: profile.organization_id,
                        full_name: profile.name,
                        email: profile.email,
                        role,
                        roles: [role],
                        status: profile.status,
                        created_at: profile.created_at.toISOString(),
                        updated_at: profile.updated_at.toISOString(),
                    },
                    permissions: permissionsForRole(role),
                },
                { headers: NO_STORE_HEADERS },
            );
        } catch {
            return Response.json({ error: 'Unauthorized' }, { status: 401, headers: NO_STORE_HEADERS });
        }
    };
}

export const handleSessionApi = createSessionApiHandler();
