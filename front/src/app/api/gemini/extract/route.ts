import {externalAiDenied,readAiInput} from '@crm/back/lib/external-ai-policy';
import { logOperationalError } from '@crm/back/lib/operational-telemetry';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { GoogleGenAI } from '@google/genai';
import { NextResponse } from 'next/server';

// List of vision models to try (fallback strategy)
const VISION_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.0-flash',
    'gemini-flash-latest',
    'gemini-pro-latest',
];

type ExtractedProduct = {
    name?: string;
    sku?: string;
    quantity?: number;
};

async function handlePOST(request: Request) {
    // 1. Auth Guard (iron-session)
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied=externalAiDenied('product-extraction');if(denied)return denied;

    // 2. Validation
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'Server configuration error: GEMINI_API_KEY missing' }, { status: 500 });
    }

    try {
        const client = new GoogleGenAI({ apiKey });
        const payload = await readAiInput(request,7000000);
        const { imageData, mimeType } = payload;

        if (typeof imageData!=='string'||!imageData||imageData.length>6500000||!/^[A-Za-z0-9+/]+={0,2}$/.test(imageData)||!['image/png','image/jpeg','image/webp','application/pdf'].includes(mimeType)) {
            return NextResponse.json({ error: "Os campos 'imageData' e 'mimeType' são obrigatórios." }, { status: 400 });
        }

        const prompt = `Analise este arquivo (imagem ou PDF de planilha/lista de produtos).
Extraia os dados dos produtos em formato JSON.
Preciso de um array de objetos com estas chaves exatas:
- sku (string, se houver, senão vazio)
- name (string, o nome do produto)
- quantity (number, quantidade)
- unit_price (number, preço unitário. Converta para number. Ex: "R$ 1.200,00" -> 1200)
- total (number, total da linha)
- category (string, Categorize como 'Hardware', 'Software', 'Serviço' ou 'Suporte')
- subcategory (string, Categorize como 'Storage', 'Servidor', 'Licença', 'Instalação', etc)

REGRAS IMPORTANTES:
1. Ignore linhas de cabeçalho como "Infraestrutura de Hardware", "CONFIGURAÇÃO POR SERVIDOR", "Valor Total", etc. Não os extraia como produtos.
2. Se houver itens como "2.4TB 10K 2.5 Inch HDD" ou "Flash Drive", mantenha a descrição completa.
3. Se não houver cabeçalhos claros, infira pelo conteúdo. 
4. Apenas devolva o JSON, sem markdown.`;

        let lastError: unknown;

        // One configured model only: no automatic fallback charges.
        const configuredModel=process.env.CRM_GEMINI_MODEL;
        if(!configuredModel||!/^gemini-[a-z0-9.-]{1,80}$/.test(configuredModel))throw Error('Modelo não configurado.');
        for (const modelName of [configuredModel]) {
            try {
                const result = await client.models.generateContent({
                    model: modelName,
                    contents: [{
                        role: "user",
                        parts: [
                            { text: prompt },
                            { inlineData: { data: imageData, mimeType } }
                        ]
                    }]
                });

                const text = result.text;
                if (!text) throw new Error('Resposta vazia do modelo');

                // Match JSON array
                let parsedData: ExtractedProduct[];
                const jsonMatch = text.match(/\[[\s\S]*\]/);
                if (jsonMatch) {
                    parsedData = JSON.parse(jsonMatch[0]);
                } else {
                    parsedData = JSON.parse(text);
                }

                // POST-PROCESSING blacklist
                const BLACKLIST_PATTERNS = [
                    /configura[çc][ãa]o por/i,
                    /infraestrutura/i,
                    /especifica[çc][ãa]o unit[áa]ria/i,
                    /valor total/i,
                    /total venda/i
                ];

                parsedData = parsedData.filter((item: ExtractedProduct) => {
                    const name = item.name || '';
                    if (BLACKLIST_PATTERNS.some(pattern => pattern.test(name))) {
                        return false;
                    }
                    // Remove if price/quantity/name are all effectively empty/zero
                    if (!item.name && !item.sku && (!item.quantity || item.quantity === 0)) {
                        return false;
                    }
                    return true;
                });

                if(!Array.isArray(parsedData)||parsedData.length>500||parsedData.some((p:any)=>
                    typeof p.name!=='string'||!p.name.trim()||p.name.length>2000||
                    typeof p.quantity!=='number'||!Number.isFinite(p.quantity)||p.quantity<=0||
                    typeof p.unit_price!=='number'||!Number.isFinite(p.unit_price)||p.unit_price<0||
                    typeof p.total!=='number'||!Number.isFinite(p.total)||p.total<0))
                    throw Error('Itens extraídos incompletos ou inválidos.');
                return NextResponse.json({ products: parsedData,source:'external_draft',requiresReview:true });

            } catch (error: unknown) {
                logOperationalError('api.gemini.extract.model', error);
                lastError = error;
            }
        }

        throw lastError || new Error('Todos os modelos falharam');

    } catch (error) {
        logOperationalError('api.gemini.extract', error);
        return NextResponse.json({ error: 'Erro ao processar imagem' }, { status: 500 });
    }
}

export async function POST(request: Request) {
    return runWithNextContext(() => handlePOST(request), request);
}
