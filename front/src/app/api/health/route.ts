import { NextResponse } from 'next/server';
import { requirePermission } from '@crm/back/lib/server-authorization';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { readOperationalReadiness } from '@crm/back/lib/operational-readiness';
import { observeApi } from '@crm/back/lib/operational-telemetry';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

// Deliberately NOT public. The current administrator profile is verified
// server-side before accessing the service-role database client.
export async function GET() {
    return runWithNextContext(() => observeApi('health.readiness', async () => {
        let context;
        try { context = await requirePermission('audit:view'); }
        catch { return NextResponse.json({ error: 'Acesso negado.' }, { status: 403, headers }); }
        const readiness = await readOperationalReadiness(context);
        return NextResponse.json(readiness, { status: readiness.status === 'ready' ? 200 : 503, headers });
    }));
}
