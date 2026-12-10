import { observeApi } from '../../../../lib/operational-telemetry';
import { externalAiDenied, readProviderJson } from '../../../../lib/external-ai-policy';
import { requireSessionContext } from '@/lib/auth-server';
import { NextResponse } from 'next/server';

async function handleGET(request: Request) {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied=externalAiDenied('model-list');if(denied)return denied;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'Server configuration error: GEMINI_API_KEY missing' }, { status: 500 });
    }

    try {
        // Use REST API directly since SDK list() returns empty or behaves differently
        const url='https://generativelanguage.googleapis.com/v1beta/models';
        const response=await fetch(url,{headers:{'x-goog-api-key':apiKey},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});

        if (!response.ok) {
            throw new Error('Não foi possível carregar os modelos de IA.');
        }

        const data = await readProviderJson(response,512000);
        if (!data || typeof data !== 'object' || Array.isArray(data) ||
            (data.models !== undefined && !Array.isArray(data.models))) throw new Error('Lista de modelos inválida.');
        // The provider may omit an empty repeated field.
        const models = data.models ?? [];
        // Never relay unexpected provider objects as display metadata, or treat a
        // malformed method string as a valid list of supported methods.
        if (models.some((m: any) => !m || typeof m !== 'object' || Array.isArray(m) ||
            ['name', 'displayName', 'description'].some(key => m[key] !== undefined && typeof m[key] !== 'string') ||
            ['inputTokenLimit', 'outputTokenLimit'].some(key => m[key] !== undefined &&
                (typeof m[key] !== 'number' || !Number.isSafeInteger(m[key]) || m[key] < 0)) ||
            (m.supportedGenerationMethods !== undefined && (!Array.isArray(m.supportedGenerationMethods) ||
                m.supportedGenerationMethods.some((method: unknown) => typeof method !== 'string'))))) {
            throw new Error('Lista de modelos inválida.');
        }

        // Filter only models that support generateContent
        const contentModels = models.filter((m: any) =>
            m.supportedGenerationMethods?.includes('generateContent')
        );

        const modelList = contentModels.map((m: any) => ({
            name: m.name,
            displayName: m.displayName,
            description: m.description,
            supportedGenerationMethods: m.supportedGenerationMethods,
            inputTokenLimit: m.inputTokenLimit,
            outputTokenLimit: m.outputTokenLimit
        }));

        return NextResponse.json({
            total: modelList.length,
            allModels: models.length,
            models: modelList
        });

    } catch {
        console.error('[GeminiModelsRoute] models list failed');
        return NextResponse.json({ error: 'Não foi possível carregar os modelos de IA.' }, { status: 500 });
    }
}

export async function GET(request: Request) {
    return observeApi('ai.model-list', () => handleGET(request));
}
