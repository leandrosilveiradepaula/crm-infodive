import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import {
    externalAiDenied,
    readAiInput,
    AiPayloadError,
    generateExternalPartsJson,
    type AiPart,
} from '@crm/back/lib/external-ai-policy';
import { NextResponse } from 'next/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';

async function handlePOST(req: Request) {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied = externalAiDenied('company-extraction');
    if (denied) return denied;
    try {
        const { text, image } = await readAiInput(req, 4200000);
        if (
            (text != null && (typeof text !== 'string' || text.length > 50000)) ||
            (image != null && typeof image !== 'string')
        ) {
            return NextResponse.json({ error: 'Dados inválidos.' }, { status: 400 });
        }

        if (!text && !image) {
            return NextResponse.json({ error: 'Text or image is required' }, { status: 400 });
        }

        const promptParts: AiPart[] = [];

        if (image) {
            const matches = image.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/);

            if (matches && matches.length === 3) {
                promptParts.push({
                    inlineData: {
                        data: matches[2],
                        mimeType: matches[1],
                    },
                });
                promptParts.push('Analise este documento/imagem de empresa (Cartão CNPJ, Cartão de Visitas, etc).');
            } else {
                return NextResponse.json({ error: 'Invalid image format' }, { status: 400 });
            }
        }

        if (text) {
            promptParts.push(`Texto extraído/fornecido:\n"""\n${text}\n"""`);
        }

        promptParts.push(`
        Extraia os dados da empresa em formato JSON estrito.
        Não inclua markdown, apenas o JSON.
        
        Campos requeridos (retorne string vazia "" se não encontrar):
        - name (Razão Social ou Nome Fantasia principal)
        - cnpj (Formato XX.XXX.XXX/0001-XX)
        - ie (Inscrição Estadual)
        - zip (CEP - Formato XXXXX-XXX)
        - street (Logradouro)
        - number (Número)
        - complement (Complemento)
        - neighborhood (Bairro)
        - city (Cidade)
        - state (UF - Sigla)
        - email
        - phone (Telefone principal)
        - website
        
        Exemplo de saída:
        {
            "name": "Empresa Exemplo Ltda",
            "cnpj": "12.345.678/0001-90",
            "ie": "123.456.789.111",
            "zip": "01000-000",
            "street": "Av. Paulista",
            "number": "1000",
            "complement": "Sala 10",
            "neighborhood": "Bela Vista",
            "city": "São Paulo",
            "state": "SP",
            "email": "contato@empresa.com",
            "phone": "(11) 3000-0000",
            "website": "www.empresa.com"
        }
        `);

        const parsed = await generateExternalPartsJson('company-extraction', promptParts, 4096);
        try {
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid extraction');
            const record = parsed as Record<string, unknown>;
            const fields = [
                'name',
                'cnpj',
                'ie',
                'zip',
                'street',
                'number',
                'complement',
                'neighborhood',
                'city',
                'state',
                'email',
                'phone',
                'website',
            ];
            const data = Object.fromEntries(
                fields.map((key) => [key, typeof record[key] === 'string' ? record[key].slice(0, 1000) : '']),
            );
            return NextResponse.json({ data });
        } catch (error) {
            logOperationalError('api.gemini.parse_company.response_parse', error);
            return NextResponse.json({ error: 'Falha ao processar resposta da IA' }, { status: 500 });
        }
    } catch (error) {
        if (error instanceof AiPayloadError) {
            return NextResponse.json({ error: error.message }, { status: error.status });
        }
        logOperationalError('api.gemini.parse_company', error);

        return NextResponse.json({ error: 'Erro ao processar dados da empresa' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    return runWithNextContext(() => observeApi('ai.company-extraction', () => handlePOST(req)), req);
}
