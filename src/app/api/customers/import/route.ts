import { observeApi } from '../../../../lib/operational-telemetry';
import { externalAiDenied, readAiInput, AiPayloadError, generateExternalJson } from '../../../../lib/external-ai-policy';
import { NextResponse } from 'next/server';
import { requireSessionContext } from '@/lib/auth-server';

const accountFields = ['name','cnpj','ie','segment','zip','street','number','complement','neighborhood','city','state','relationship_type'] as const;
const contactFields = ['name','email','mobile_phone','role'] as const;

// The preview and subsequent import consume this provider output directly.
// Keep only the fields requested in the prompt, and reject malformed values
// instead of returning a successful response that cannot be reviewed/imported.
function importRow(value: unknown) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Importação inválida.');
    const row = value as Record<string, unknown>;
    if (typeof row.name !== 'string' || !row.name.trim() || typeof row.cnpj !== 'string' || !row.cnpj.trim()) throw Error('Importação inválida.');
    const result: Record<string, unknown> = {};
    for (const key of accountFields) {
        if (row[key] !== undefined && row[key] !== null && typeof row[key] !== 'string') throw Error('Importação inválida.');
        if (row[key] !== undefined) result[key] = row[key];
    }
    if (row.contacts != null) {
        if (!Array.isArray(row.contacts)) throw Error('Importação inválida.');
        result.contacts = row.contacts.map((value: unknown) => {
            if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Importação inválida.');
            const contact = value as Record<string, unknown>;
            if (typeof contact.name !== 'string' || !contact.name.trim()) throw Error('Importação inválida.');
            const picked: Record<string, unknown> = {};
            for (const key of contactFields) {
                if (contact[key] !== undefined && contact[key] !== null && typeof contact[key] !== 'string') throw Error('Importação inválida.');
                if (contact[key] !== undefined) picked[key] = contact[key];
            }
            if (contact.is_primary !== undefined && contact.is_primary !== null && typeof contact.is_primary !== 'boolean') throw Error('Importação inválida.');
            if (contact.is_primary !== undefined) picked.is_primary = contact.is_primary;
            return picked;
        });
    }
    return result;
}

async function handlePOST(req: Request) {
    try { await requireSessionContext(); } catch { return NextResponse.json({error:'Unauthorized'},{status:401}); }
    try {
        const denied = externalAiDenied('customer-import');
        if (denied) return denied;
        const { fileName, fileContent, contentType } = await readAiInput(req, 300000) as Record<string,unknown>;

        if (typeof fileContent !== 'string' || !fileContent.trim() || typeof fileName !== 'string' || fileName.length > 300 || typeof contentType !== 'string' || contentType.length > 150) {
            return NextResponse.json({ error: 'Conteúdo do arquivo é obrigatório' }, { status: 400 });
        }

        const prompt = `
        Você é um especialista em análise de dados de CRM. 
        Recebi um arquivo de importação de clientes (${fileName}) no formato ${contentType}.
        
        Conteúdo do arquivo (primeiras linhas/amostra):
        """
        ${fileContent}
        """

        Sua tarefa é analisar o cabeçalho e o conteúdo para mapear as colunas para o esquema do nosso CRM.
        Identifique os seguintes campos para cada linha:
        - name (Razão Social/Nome da Empresa) - OBRIGATÓRIO
        - cnpj (CNPJ da empresa) - OBRIGATÓRIO (tente extrair apenas números ou formatado)
        - ie (Inscrição Estadual)
        - segment (Segmento de atuação)
        - zip (CEP)
        - street (Rua/Logradouro)
        - number (Número)
        - complement (Complemento)
        - neighborhood (Bairro)
        - city (Cidade)
        - state (UF)
        - relationship_type (Cliente, Fornecedor, Parceiro, etc. Se não identificado, use 'Cliente')
        
        CONTATOS (as colunas podem estar misturadas):
        Cada empresa pode ter um ou mais contatos. Procure por:
        - contact_name (Nome do contato)
        - contact_email (Email do contato)
        - contact_mobile (Celular do contato)
        - contact_role (Cargo)

        Retorne um objeto JSON com a seguinte estrutura:
        {
            "mappedData": [
                {
                    "name": "...",
                    "cnpj": "...",
                    "ie": "...",
                    "segment": "...",
                    "zip": "...",
                    "street": "...",
                    "number": "...",
                    "complement": "...",
                    "neighborhood": "...",
                    "city": "...",
                    "state": "...",
                    "relationship_type": "...",
                    "contacts": [
                        {
                            "name": "...",
                            "email": "...",
                            "mobile_phone": "...",
                            "role": "...",
                            "is_primary": true
                        }
                    ]
                }
            ],
            "stats": {
                "totalDetected": 0,
                "confidenceScore": 0.95
            }
        }

        REGRAS CRÍTICAS:
        1. Se houver múltiplas pessoas na mesma linha, crie múltiplos contatos para a mesma empresa.
        2. Normalize os nomes de cidades e estados.
        3. Se não houver CNPJ, ignore a linha ou tente extrair o máximo possível, mas o CNPJ é a chave de unificação.
        4. Retorne APENAS o JSON, sem markdown.
        `;

        const data=await generateExternalJson('customer-import',prompt,8192) as any;
        try {
            if(!data||!Array.isArray(data.mappedData)||data.mappedData.length>500||!Number.isSafeInteger(data.stats?.totalDetected)||data.stats.totalDetected<data.mappedData.length||typeof data.stats?.confidenceScore!=='number'||!Number.isFinite(data.stats.confidenceScore)||data.stats.confidenceScore<0||data.stats.confidenceScore>1)throw Error('Importação inválida.');
            const mappedData = data.mappedData.map(importRow);
            return NextResponse.json({ mappedData, stats: { totalDetected: data.stats.totalDetected, confidenceScore: data.stats.confidenceScore } });
        } catch {
            console.error('[CustomersImportRoute] customer import response parse failed');
            return NextResponse.json({ error: 'Falha ao processar os dados com IA' }, { status: 500 });
        }

    } catch (error) {
        if(error instanceof AiPayloadError)return NextResponse.json({error:error.message},{status:error.status});
        console.error('[CustomersImportRoute] customer import failed');
        return NextResponse.json({ error: 'Erro ao importar clientes' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    return observeApi('ai.customer-import', () => handlePOST(req));
}
