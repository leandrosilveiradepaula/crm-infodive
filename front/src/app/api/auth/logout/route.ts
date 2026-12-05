import { NextResponse } from 'next/server';
import { getSession } from '@crm/back/lib/session';
import { logOperationalError } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { cookies } from 'next/headers';

async function handlePOST() {
    try {
        const session = await getSession();
        session.destroy();

        const cookieStore = await cookies();
        cookieStore.delete('crm_access_token');
        cookieStore.delete('crm_provider_token');
        cookieStore.delete('crm_refresh_token');
        cookieStore.delete('crm_mail_binding');
        cookieStore.delete('crm_mail_intent');
        cookieStore.delete('crm_mail_connection');

        return NextResponse.json({ success: true });
    } catch (error) {
        logOperationalError('api.auth.logout', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

export async function POST() {
    return runWithNextContext(() => handlePOST());
}
