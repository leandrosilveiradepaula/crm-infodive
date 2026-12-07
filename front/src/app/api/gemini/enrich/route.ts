import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { externalAiDenied, readAiInput, AiPayloadError, generateExternalJson } from '@crm/back/lib/external-ai-policy';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextResponse } from 'next/server';

async function handlePOST(request: Request) {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied = externalAiDenied('lead-enrichment');
    if (denied) return denied;

    try {
        const { company, website } = await readAiInput(request, 6000);

        if (
            typeof company !== 'string' ||
            !company.trim() ||
            company.length > 500 ||
            (website != null && (typeof website !== 'string' || website.length > 1000))
        ) {
            return NextResponse.json({ error: "O campo 'company' é obrigatório" }, { status: 400 });
        }

        const prompt = `Atue como um Especialista em Pesquisa de Vendas B2B (Sales Research Analyst).
Sua tarefa é enriquecer os dados de um lead potencial para que eu possa fazer uma abordagem comercial mais efetiva.

Empresa: ${company}
Website: ${website || 'Não informado (tente encontrar baseado no nome)'}

Não trate isto como pesquisa atual verificada. Gere hipóteses comerciais para revisão, não atribua tecnologias, conquistas ou fatos não comprovados. Gere um JSON estrito com as seguintes informações:

1. "summary": Um resumo executivo de 2 frases sobre o que a empresa faz. Foco no modelo de negócios.
2. "tags": Um array de strings com as 3-5 principais tecnologias ou setores da empresa (ex: "SaaS", "AWS", "E-commerce", "Fintech").
3. "talking_points": Um array de strings com 2 "quebra-gelos" ou pontos de conversa para iniciar uma venda. Foco em desafios comuns do setor ou conquistas recentes típicas.

Formato de resposta esperado (JSON puro, sem markdown):
{
  "summary": "...",
  "tags": ["...", "..."],
  "talking_points": ["...", "..."]
}
`;

        const raw = await generateExternalJson('lead-enrichment', prompt, 2000);
        const enrichedData =
            raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
        const list = (v: unknown): v is string[] =>
            Array.isArray(v) &&
            v.length <= 5 &&
            v.every((x) => typeof x === 'string' && Boolean(x.trim()) && x.length <= 500);
        if (
            !enrichedData ||
            typeof enrichedData.summary !== 'string' ||
            !enrichedData.summary.trim() ||
            enrichedData.summary.length > 1500 ||
            !list(enrichedData.tags) ||
            !list(enrichedData.talking_points)
        ) {
            throw Error('Resposta inválida.');
        }
        return NextResponse.json({
            summary: enrichedData.summary,
            tags: enrichedData.tags,
            talking_points: enrichedData.talking_points,
        });
    } catch (error: unknown) {
        if (error instanceof AiPayloadError) {
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
        logOperationalError('api.gemini.enrich', error);
        return NextResponse.json(
            {
                error: 'Não foi possível confirmar as sugestões de pesquisa comercial.',
            },
            { status: 500 },
        );
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => observeApi('ai.lead-enrichment', () => handlePOST(request)), request);
}
