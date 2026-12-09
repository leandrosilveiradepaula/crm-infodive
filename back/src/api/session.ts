import { requireSessionContext } from '../lib/auth-server';
import { UserService } from '../services/UserService';
import { isKnownRole, permissionsForRole } from '../domain/permission-matrix';

/** Existing session endpoint; independent from the provider/login flow. */
export async function handleSessionApi(): Promise<Response> {
    const headers = { 'Cache-Control': 'private, no-store' };
    try {
        const { userId, organizationId } = await requireSessionContext();
        const result = await UserService.getUserProfile(userId, organizationId);
        if (!result.success || !result.data || !isKnownRole(result.data.role)) {
            return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
        }
        return Response.json({
            isLoggedIn: true, userId, profile: result.data,
            permissions: permissionsForRole(result.data.role),
        }, { headers });
    } catch {
        return Response.json({ error: 'Unauthorized' }, { status: 401, headers });
    }
}
