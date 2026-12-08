import { observeApi } from '@/lib/operational-telemetry';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requirePermission } from '@/lib/server-authorization';
import { AiPayloadError, readAiInput, readProviderJson } from '../../../../lib/external-ai-policy';
import { validateReconciliationResponse } from '@/lib/reconciliation-validation';

type InstallmentSalesOrder = {
    deal?: {
        title?: string;
        customer?: {
            name?: string;
        };
    };
};

const MAX_STATEMENT_LENGTH = 100_000;
// A JSON escape can use six bytes per UTF-16 code unit, plus the object envelope.
const MAX_BODY_BYTES = MAX_STATEMENT_LENGTH * 6 + 20;
const MAX_PROVIDER_RESPONSE_BYTES = 1_000_000;

async function handlePOST(req: NextRequest) {
    try {
        const { organizationId } = await requirePermission('goals:manage');
        if (process.env.CRM_ALLOW_EXTERNAL_BANK_RECONCILIATION !== 'true') return NextResponse.json({ success:false,error:'Conciliação externa ainda não autorizada. Utilize a revisão manual das parcelas.' },{status:503});
        const { statementText } = await readAiInput(req, MAX_BODY_BYTES);
        if (typeof statementText !== 'string' || !statementText.trim() || statementText.length > MAX_STATEMENT_LENGTH) {
            return NextResponse.json({ success: false, error: 'Extrato inválido.' }, { status: 400 });
        }

        const supabase = createAdminClient();
        
        // 1. Fetch pending installments with deal/customer info
        const { data: installments, count, error: instError } = await supabase
            .from('sales_order_installments')
            .select(`
                id,
                amount,
                due_date,
                status,
                sales_order:sales_orders!inner (
                    id,
                    organization_id,
                    deal_id,
                    deal:deals (
                        id, organization_id, account_id, title,
                        customer:accounts!deals_account_id_fkey(id, organization_id, name)
                    )
                )
            `,{count:'exact'})
            .eq('organization_id', organizationId)
            .eq('sales_order.organization_id', organizationId)
            .eq('sales_order.billing_entity', 'infodive')
            .in('status', ['pending', 'overdue']).limit(1001);

        if (instError || !Array.isArray(installments) || count!==installments.length || installments.length > 1000 ||
            installments.some((i:any)=>!i.sales_order||i.sales_order.organization_id!==organizationId||
                (i.sales_order.deal_id!=null&&(!i.sales_order.deal||i.sales_order.deal.id!==i.sales_order.deal_id||
                    i.sales_order.deal.organization_id!==organizationId||
                    (i.sales_order.deal.account_id!=null&&(!i.sales_order.deal.customer||
                        i.sales_order.deal.customer.organization_id!==organizationId||
                        i.sales_order.deal.customer.id!==i.sales_order.deal.account_id)))))) throw new Error('Conciliação indisponível, vínculos inconsistentes ou lote acima do limite.');

        if (installments.length === 0) {
            return NextResponse.json({ success: true, data: { matches: [] } });
        }

        const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY;
        if (!apiKey) throw new Error('Gemini API Key not configured');

        // 2. Call Gemini v1 API directly to avoid SDK v1beta issues
        const genAIUrl = 'https://generativelanguage.googleapis.com/v1/models/gemini-1.5-flash:generateContent';
        
        const prompt = `
            Você é um assistente financeiro especializado em reconciliação bancária.
            Sua tarefa é cruzar os dados de um extrato bancário com as parcelas pendentes no CRM.

            EXTRATO BANCÁRIO:
            """
            ${statementText}
            """

            PARCELAS PENDENTES NO CRM:
            ${JSON.stringify(installments.map(i => {
                const salesOrder = i.sales_order as InstallmentSalesOrder | null;

                return {
                    id: i.id,
                    amount: i.amount,
                    due_date: i.due_date,
                    customer: salesOrder?.deal?.customer?.name,
                    deal_title: salesOrder?.deal?.title
                };
            }))}

            REGRAS:
            1. Identifique correspondências entre as entradas do extrato e as parcelas.
            2. Uma correspondência pode ser baseada no valor EXATO e proximidade de nome.
            3. Retorne APENAS um JSON no formato:
            {
                "matches": [
                    {
                        "installment_id": "uuid",
                        "statement_entry": "texto da linha do extrato",
                        "confidence": 0.0 a 1.0,
                        "reason": "por que você acha que coincidem"
                    }
                ]
            }
        `;

        const aiRes = await fetch(genAIUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(30_000),
            body: JSON.stringify({
                contents: [{ parts: [{ text: prompt }] }]
            })
        });

        const aiData = await readProviderJson(aiRes, MAX_PROVIDER_RESPONSE_BYTES);
        const candidates = aiData?.candidates;
        if (!Array.isArray(candidates) || candidates.length !== 1 || candidates[0]?.finishReason !== 'STOP') {
            throw new Error('Resposta da conciliação incompleta.');
        }
        const parts: unknown = candidates[0].content?.parts;
        if (!Array.isArray(parts) || parts.length === 0 || parts.some(part => typeof part?.text !== 'string')) {
            throw new Error('Resposta da conciliação inválida.');
        }
        const aiText = parts.filter(part => part.thought !== true).map(part => part.text).join('');

        // Robust JSON parsing
        const jsonMatch = aiText.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
            console.error('[SalesReconcileRoute] reconciliation response parse failed');
            throw new Error('Could not parse AI response as JSON');
        }

        const result = validateReconciliationResponse(JSON.parse(jsonMatch[0]), installments.map(i=>i.id), statementText);
        if (!result) return NextResponse.json({success:false,error:'Resposta da conciliação inválida. Revise manualmente.'},{status:422});
        return NextResponse.json({ success: true, data: result });

    } catch (error) {
        if (error instanceof AiPayloadError) {
            return NextResponse.json({ success: false, error: error.message }, { status: error.status });
        }
        if (error instanceof Error && error.message.startsWith('Unauthorized:')) {
            return NextResponse.json({ success: false, error: 'Sessão não autorizada.' }, { status: 401 });
        }
        if (error instanceof Error && error.message.startsWith('Forbidden:')) {
            return NextResponse.json({ success: false, error: 'Acesso negado.' }, { status: 403 });
        }
        console.error('[SalesReconcileRoute] reconciliation failed');
        return NextResponse.json({ 
            success: false, 
            error: 'Erro ao reconciliar vendas'
        }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    return observeApi('sales.reconcile', () => handlePOST(req));
}
