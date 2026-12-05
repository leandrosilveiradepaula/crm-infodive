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

        if(!Array.isArray(products)||products.length>100||products.some((p:any)=>typeof p?.name!=='string'||p.name.length>2000||(p.description!=null&&(typeof p.description!=='string'||p.description.length>10000))))throw Error('Produtos inválidos.');
        // Prepare context for AI
        const productList = products.map((p: any) =>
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

        if(!Array.isArray(specs)||specs.length>50||specs.some((s:any)=>typeof s?.label!=='string'||s.label.length>300||typeof s.value!=='string'||s.value.length>1500))throw Error('Especificações inválidas.');
        return NextResponse.json({ specs:specs.map((s:any)=>({label:s.label,value:s.value})),requiresReview:true });

    } catch (error) {
        logOperationalError('api.gemini.specs', error);
        // Fallback to empty array (client will handle or use local logic) or return error
        return NextResponse.json({ error: 'Não foi possível processar as especificações.' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => handlePOST(request), request);
}
