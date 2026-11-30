import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/server-authorization';

// Numbers are assigned only by the transaction that persists the draft.
export async function GET() {
    try { await requirePermission('deals:edit'); }
    catch { return NextResponse.json({ error: 'Acesso negado.' }, { status: 403 }); }
    return NextResponse.json({ error: 'O número é atribuído ao salvar a proposta.' }, { status: 410 });
}
