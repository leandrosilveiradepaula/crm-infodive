import { NextResponse } from 'next/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { UserService } from '@crm/back/services/UserService';

/** The session's cached organizationId is NOT a source of authority. */
async function handleGET() {
    try {
        const { userId, organizationId } = await requireSessionContext();
        const profileRes = await UserService.getUserProfile(userId, organizationId);
        if (!profileRes.success || !profileRes.data) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        return NextResponse.json({ isLoggedIn: true, userId, profile: profileRes.data });
    } catch {
        // Revoked/invalid profiles and unavailable backends always fail closed.
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
}

export async function GET() {
    return runWithNextContext(() => handleGET());
}
