import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { observeApi } from '@/lib/operational-telemetry';

const MAX_BODY = 4200000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Count bytes while reading, including requests with absent or false Content-Length.
async function readBody(request: NextRequest): Promise<string | null> {
    if (Number(request.headers.get('content-length')) > MAX_BODY) return null;
    const reader = request.body?.getReader();
    if (!reader) return null;
    const parts: Uint8Array[] = [];
    let size = 0;
    try {
        while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > MAX_BODY) {
                try { await reader.cancel(); } catch { /* retain the invalid response */ }
                return null;
            }
            parts.push(value);
        }
    } finally { reader.releaseLock(); }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(parts)); }
    catch { return null; }
}
const signaturePattern = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/;
function text(value: unknown, max: number, required = false): value is string {
    return typeof value === 'string' && value.length <= max && (!required || !!value.trim());
}
const invalid = () => NextResponse.json({ error: 'Dados de assinatura inválidos ou termos não aceitos.' }, { status: 400 });
async function handlePOST(request: NextRequest) {
    try {
        const raw = await readBody(request);
        if (raw === null) return invalid();
        let body;
        try { body = JSON.parse(raw); } catch { return invalid(); }
        if (!body || body.agreedToTerms !== true || !text(body.token,256,true) || body.token.length<16
            || !text(body.signatureData,4000000,true) || !signaturePattern.test(body.signatureData)
            || !['draw','type','upload'].includes(body.signatureType)
            || !text(body.signerName,250,true) || !text(body.signerEmail,320,true)
            || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.signerEmail.trim())
            || (body.signerCompany != null && !text(body.signerCompany,500))
            || (body.signerTitle != null && !text(body.signerTitle,250))) return invalid();
        const { data, error } = await createAdminClient().rpc('sign_proposal', {
            token_input: body.token, signature_data_input: body.signatureData, signature_type_input: body.signatureType,
            signer_name_input: body.signerName.trim(), signer_email_input: body.signerEmail.trim().toLowerCase(),
            signer_company_input: body.signerCompany?.trim() || null, signer_title_input: body.signerTitle?.trim() || null,
            signer_ip_input: (request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || 'unknown').slice(0,500),
            user_agent_input: (request.headers.get('user-agent') || '').slice(0,1000),
        });
        if (!error && data?.success === false) {
            return NextResponse.json({ error: 'Proposta inválida ou indisponível para assinatura.' }, { status: 400 });
        }
        if (error || data?.success !== true || typeof data.signatureId !== 'string' || !UUID.test(data.signatureId)
            || typeof data.certificateHash !== 'string' || !/^[a-f0-9]{64}$/.test(data.certificateHash)
            || typeof data.replayed !== 'boolean') {
            return NextResponse.json({ error: 'Assinatura não confirmada. Atualize a proposta antes de tentar novamente.' }, { status: 502 });
        }
        return NextResponse.json({ success:true, signatureId:data.signatureId, certificateHash:data.certificateHash,
            replayed:data.replayed }, { headers: { 'Cache-Control':'private, no-store' } });
    } catch {
        console.error('[ProposalSignRoute] proposal signing failed');
        return NextResponse.json({ error:'Assinatura não confirmada. Atualize a proposta antes de tentar novamente.' }, { status:500 });
    }
}

export async function POST(request: NextRequest) {
    return observeApi('proposal.sign', () => handlePOST(request));
}
