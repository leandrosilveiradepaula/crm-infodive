import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextResponse } from 'next/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { EditorProposalError, persistEditorDraft } from '@crm/back/lib/editor-proposal-draft';

async function handlePOST(request: Request) {
    let ctx;
    try { ctx = await requireSessionContext(); }
    catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }
    try {
        const saved = await persistEditorDraft(ctx, await request.json());
        return NextResponse.json({ success: true, proposalId: saved.id, version: saved.version });
    } catch (error) {
        if (error instanceof EditorProposalError) return NextResponse.json({ error: error.message }, { status: error.status });
        logOperationalError('api.proposals.save_draft', error);
        return NextResponse.json({ error: 'Não foi possível salvar o rascunho.' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('proposal.draft.save', () => handlePOST(request)), request);
}
