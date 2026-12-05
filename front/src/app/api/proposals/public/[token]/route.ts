import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@crm/back/lib/supabase/admin';
import { logOperationalError } from '@crm/back/lib/operational-telemetry';
import { publicProposalContent, publicProposalProducts } from '@crm/back/lib/public-proposal-payload';
import { runWithNextContext } from '@/lib/next-request-adapter';

async function handleGET(
    request: NextRequest,
    { params }: { params: Promise<{ token: string }> }
) {
    try {
        const supabase = createAdminClient();
        const { token } = await params;

        if (!token || token.length < 16 || token.length > 256) {
            return NextResponse.json(
                { error: 'Token não fornecido' },
                { status: 400 }
            );
        }

        // Call RPC function to get proposal by public token
        const { data, error } = await supabase
            .rpc('get_proposal_by_public_token', { token_input: token });

        if (error) {
            logOperationalError('api.proposals.public.rpc', error);
            return NextResponse.json(
                { error: 'Erro ao buscar proposta' },
                { status: 500 }
            );
        }

        if (!data) {
            return NextResponse.json(
                { error: 'Proposta não encontrada ou não disponível' },
                { status: 404 }
            );
        }

        const content = data.content_json ?? data.content;
        const contentProducts = content && typeof content === 'object' && 'products' in content
            ? (content as Record<string, unknown>).products
            : undefined;
        const products = publicProposalProducts(data.products_json ?? data.products ?? contentProducts);
        const mappedData = {
            id: data.id, title: data.title, number: data.number, status: data.status, version: data.version,
            company_name: data.company_name || data.customer_name, customer_name: data.company_name || data.customer_name,
            subtotal: data.subtotal, discount: data.discount, total: data.total,
            createdAt: data.created_at, updatedAt: data.updated_at, validUntil: data.valid_until,
            sentAt: data.sent_at, viewedAt: data.viewed_at, signedAt: data.signed_at,
            allow_signature: data.allow_signature === true,
            content: publicProposalContent(content), products,
        };
        return NextResponse.json(mappedData, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy':'no-referrer' } });
    } catch (error) {
        logOperationalError('api.proposals.public', error);
        return NextResponse.json(
            { error: 'Erro interno do servidor' },
            { status: 500 }
        );
    }
}

export async function GET(
    request: NextRequest,
    context: { params: Promise<{ token: string }> }
) {
    return runWithNextContext(() => handleGET(request, context), request);
}
