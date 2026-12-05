import {externalAiDenied,readAiInput} from '@crm/back/lib/external-ai-policy';
import { logOperationalError } from '@crm/back/lib/operational-telemetry';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

async function handlePOST(request: Request) {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied=externalAiDenied('hardware-specs');if(denied)return denied;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'Server configuration error: GEMINI_API_KEY missing' }, { status: 500 });
    }

    try {
        const client = new GoogleGenAI({ apiKey });
        const { products } = await readAiInput(request,100000);

        const isValidSpecInput = (p: unknown): p is { name: string; description?: string | null } => {
            if (!p || typeof p !== 'object') return false;
            const item = p as Record<string, unknown>;
            return typeof item.name === 'string' && item.name.length <= 2000 &&
                (item.description == null || (typeof item.description === 'string' && item.description.length <= 10000));
        };
        if(!Array.isArray(products)||products.length>100||products.some((p: unknown)=>!isValidSpecInput(p)))throw Error('Produtos inválidos.');
        const validProducts = products as Array<{ name: string; description?: string | null }>;
        // Prepare context for AI
        const productList = validProducts.map((p) =>
            `Produto: ${p.name}\nDescrição Completa: ${p.description}`
        ).join('\n\n');

        const prompt = `
Tarefa: Atuar como Especialista em Hardware IBM/Lenovo.
Analise a lista de produtos abaixo e extraia/organize as especificações técnicas MAIS IMPORTANTES para uma proposta comercial.

PRODUTOS:
${productList}

SAÍDA DESEJADA (JSON):
Um array de objetos com "label" e "value".
Exemplo:
[
  { "label": "SR630 - Processamento", "value": "2x Intel Xeon Gold 6248R 24C 3.0GHz" },
  { "label": "Storage - Capacidade", "value": "50TB Raw (12x 3.84TB SSD SAS)" }
]

CATEGORIAS PARA EXTRAIR (Se disponível):
- Processador (CPU, Cores, GHz)
- Memória (RAM, Tecnologia)
- Armazenamento (Discos, SSDs, Capacidade Total)
- Conectividade (Placas de Rede, HBAs)
- Energia (Fontes Redundantes)
- Software/Licenciamento (Windows, VMware, XClarity)

Se a descrição for um bundle JSON, analise os itens internos.
Seja conciso. "value" deve ser direto.
`;

        const result = await client.models.generateContent({
            model: "gemini-2.0-flash-exp",
            contents: [{ role: "user", parts: [{ text: prompt }] }],
        });

        const text = result.text;
        if (!text) throw new Error('Resposta vazia');

        // Extract JSON
        let specs = [];
        const jsonMatch = text.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
            specs = JSON.parse(jsonMatch[0]);
        } else {
            specs = JSON.parse(text);
        }

        const isValidSpecOutput = (s: unknown): s is { label: string; value: string } => {
            if (!s || typeof s !== 'object') return false;
            const item = s as Record<string, unknown>;
            return typeof item.label === 'string' && item.label.length <= 300 &&
                typeof item.value === 'string' && item.value.length <= 1500;
        };
        if(!Array.isArray(specs)||specs.length>50||specs.some((s: unknown)=>!isValidSpecOutput(s)))throw Error('Especificações inválidas.');
        const validSpecs = specs as Array<{ label: string; value: string }>;
        return NextResponse.json({ specs:validSpecs.map((s)=>({label:s.label,value:s.value})),requiresReview:true });

    } catch (error) {
        logOperationalError('api.gemini.specs', error);
        // Fallback to empty array (client will handle or use local logic) or return error
        return NextResponse.json({ error: 'Não foi possível processar as especificações.' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => handlePOST(request), request);
}
