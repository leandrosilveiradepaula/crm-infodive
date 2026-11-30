import { NextResponse } from 'next/server';
import { requireSessionContext } from '@/lib/auth-server';
import { EditorProposalError, persistEditorDraft } from '@/lib/editor-proposal-draft';

export async function POST(request: Request) {
    let ctx;
    try { ctx = await requireSessionContext(); }
    catch { return NextResponse.json({ error: 'Unauthorized' }, { status: 401 }); }
    try {
        const saved = await persistEditorDraft(ctx, await request.json());
        return NextResponse.json({ success: true, proposalId: saved.id, version: saved.version });
    } catch (error) {
        if (error instanceof EditorProposalError) return NextResponse.json({ error: error.message }, { status: error.status });
        console.error('[ProposalSaveDraftRoute] proposal draft save failed');
        return NextResponse.json({ error: 'Não foi possível salvar o rascunho.' }, { status: 500 });
    }
}
