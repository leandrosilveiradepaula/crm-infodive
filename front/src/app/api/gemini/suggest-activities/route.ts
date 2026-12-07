import { observeApi } from '@crm/back/lib/operational-telemetry';
import { readAiInput, AiPayloadError } from '@crm/back/lib/external-ai-policy';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { ActivityAiService } from '@crm/back/services/ActivityAiService';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextResponse } from 'next/server';

async function handlePOST(request: Request) {
    let ctx;
    try {
        ctx = await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    try {
        const input = await readAiInput(request, 1000);
        const dealId = input.dealId;
        if (
            !input ||
            typeof input !== 'object' ||
            Array.isArray(input) ||
            Object.keys(input).some((k) => !['force', 'dealId'].includes(k)) ||
            input.force !== true ||
            (dealId !== undefined && typeof dealId !== 'string')
        ) {
            return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
        }
        const result = await ActivityAiService.workspace(ctx.userId, ctx.organizationId, dealId, true);
        return NextResponse.json({ success: true, ...result }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
        if (error instanceof AiPayloadError) {
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
        return NextResponse.json({ error: 'Não foi possível gerar as recomendações comerciais.' }, { status: 409 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('activities.recommendations', () => handlePOST(request)), request);
}
