import { observeApi } from '../../../../lib/operational-telemetry';
import { externalAiDenied, readAiInput, AiPayloadError, generateExternalPartsJson, type AiPart } from '../../../../lib/external-ai-policy';
import { requireSessionContext } from '@/lib/auth-server';
import { NextResponse } from 'next/server';

async function handlePOST(req: Request) {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied=externalAiDenied('signature-extraction');if(denied)return denied;

    try {
        const { signature, image } = await readAiInput(req,4200000);

        if ((signature!=null&&(typeof signature!=='string'||signature.length>50000))||(image!=null&&(typeof image!=='string'||!/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(image)))||(!signature?.trim()&&!image)) {
            return NextResponse.json({ error: 'Signature text or image is required' }, { status: 400 });
        }

        const promptParts: AiPart[] = [];

        if (image) {
            // Image is expected to be a base64 string (data:image/png;base64,...)
            // We need to extract the base64 data and the mime type
            const matches = image.match(/^data:([a-zA-Z0-9]+\/[a-zA-Z0-9-.+]+);base64,(.+)$/);

            if (matches && matches.length === 3) {
                promptParts.push({
                    inlineData: {
                        data: matches[2],
                        mimeType: matches[1]
                    }
                });
                promptParts.push('Analise esta imagem de assinatura/cartão de visitas.');
            }
            // Se image for passada, mas o formato for inválido, ignoramos e continuamos com o texto (se existir)
        }

        if (signature?.trim()) {
            promptParts.push(`Texto da assinatura ou e-mail:\n"""\n${signature}\n"""`);
        }

        promptParts.push(`
        Analise o texto fornecido (pode ser uma assinatura simples ou o corpo de um e-mail inteiro).
        Se for um e-mail longo, role até o final/assinatura do remetente e concentre-se *exclusivamente* em extrair os dados profissionais de contato dessa pessoa que enviou o email.
        Extraia os dados em formato JSON estrito, sem markdown.
        
        Campos requeridos (retorne null se não encontrar):
        - name (Nome completo da pessoa assinando)
        - email (E-mail da pessoa)
        - mobile_phone (Celular - Formato Livre, de preferência mantenha o DDI/DDD)
        - landline_phone (Telefone Fixo)
        - whatsapp (Se aplicável)
        - role (Cargo / Título)
        - company (Empresa / Organização)
        - address (Endereço físico)
        - linkedin (URL do LinkedIn se houver)
        - website (Site da empresa)
        
        Exemplo de saída:
        {
            "name": "João Silva",
            "email": "joao@empresa.com",
            "mobile_phone": "(11) 99999-9999",
            "landline_phone": "(11) 3333-3333",
            "whatsapp": "(11) 99999-9999",
            "role": "Gerente de Vendas",
            "company": "Empresa Ltd",
            "address": "Av. Paulista, 1000 - SP",
            "linkedin": "https://linkedin.com/in/joaosilva",
            "website": "empresa.com"
        }
        `);

        // Match the provider policy's UTF-8 text budget, including instructions.
        if (promptParts.reduce((size, part) => size + (typeof part === 'string' ? Buffer.byteLength(part, 'utf8') : 0), 0) > 55000) {
            return NextResponse.json({ error: 'Entrada acima do limite.' }, { status: 413 });
        }
        const parsed = await generateExternalPartsJson('signature-extraction',promptParts,4096) as any;
        try {
            if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw Error('Extração inválida.');
            const fields=['name','email','mobile_phone','landline_phone','whatsapp','role','company','address','linkedin','website'];
            if(fields.some(k=>parsed[k]!=null&&(typeof parsed[k]!=='string'||parsed[k].length>1000)))throw Error('Extração inválida.');
            const data=Object.fromEntries(fields.map(k=>[k,parsed[k]??null]));
            return NextResponse.json({data,requiresReview:true});
        } catch {
            console.error('[GeminiParseSignatureRoute] signature response parse failed');
            return NextResponse.json({ error: 'Falha ao processar resposta da IA' }, { status: 500 });
        }

    } catch (error) {
        if(error instanceof AiPayloadError)return NextResponse.json({error:error.message},{status:error.status});
        console.error('[GeminiParseSignatureRoute] signature parse failed');

        return NextResponse.json({ error: 'Erro ao processar assinatura' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    return observeApi('ai.signature-extraction', () => handlePOST(req));
}
