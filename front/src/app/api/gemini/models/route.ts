import { observeApi, logOperationalError } from '@crm/back/lib/operational-telemetry';
import { externalAiDenied, readProviderJson } from '@crm/back/lib/external-ai-policy';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextResponse } from 'next/server';

interface GeminiModelEntry {
    name?: unknown;
    displayName?: unknown;
    description?: unknown;
    supportedGenerationMethods?: unknown;
    inputTokenLimit?: unknown;
    outputTokenLimit?: unknown;
}

async function handleGET() {
    try {
        await requireSessionContext();
    } catch {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const denied = externalAiDenied('model-list');
    if (denied) return denied;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        return NextResponse.json({ error: 'Server configuration error: GEMINI_API_KEY missing' }, { status: 500 });
    }

    try {
        // Use REST API directly since SDK list() returns empty or behaves differently
        const url = 'https://generativelanguage.googleapis.com/v1beta/models';
        const response = await fetch(url, {
            headers: { 'x-goog-api-key': apiKey },
            cache: 'no-store',
            redirect: 'error',
            signal: AbortSignal.timeout(20000),
        });

        if (!response.ok) {
            throw new Error('Não foi possível carregar os modelos de IA.');
        }

        const data = await readProviderJson(response, 512000);
        const models =
            data && typeof data === 'object' && 'models' in data && Array.isArray(data.models)
                ? (data.models as unknown[])
                : [];

        // Filter only models that support generateContent
        const contentModels = models.filter((m): m is GeminiModelEntry => {
            if (!m || typeof m !== 'object') return false;
            const methods = (m as GeminiModelEntry).supportedGenerationMethods;
            return Array.isArray(methods) && methods.includes('generateContent');
        });

        const modelList = contentModels.map((m) => ({
            name: m.name,
            displayName: m.displayName,
            description: m.description,
            supportedGenerationMethods: m.supportedGenerationMethods,
            inputTokenLimit: m.inputTokenLimit,
            outputTokenLimit: m.outputTokenLimit,
        }));

        return NextResponse.json({
            total: modelList.length,
            allModels: models.length,
            models: modelList,
        });
    } catch (error) {
        logOperationalError('api.gemini.models', error);
        return NextResponse.json({ error: 'Não foi possível carregar os modelos de IA.' }, { status: 500 });
    }
}

export async function GET(request: Request) {
    return runWithNextContext(() => observeApi('ai.model-list', () => handleGET()), request);
}
