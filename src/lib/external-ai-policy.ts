import {NextResponse} from 'next/server';
export const AI_FEATURES=['assistant','lead-enrichment','product-extraction','proposal-content','hardware-specs','company-extraction','signature-extraction','customer-import','model-list','sales-analysis'] as const;
export type AiFeature=typeof AI_FEATURES[number];
export function externalAiEnabled(feature:AiFeature){
    const entries=(process.env.CRM_ALLOW_EXTERNAL_AI_FEATURES||'').split(',').map(x=>x.trim());
    return entries.includes(feature);
}
export function externalAiDenied(feature:AiFeature){
    return externalAiEnabled(feature)?null:NextResponse.json({error:'Este recurso de IA externa ainda não foi autorizado. Use o fluxo manual.'},{status:503,headers:{'Cache-Control':'private, no-store'}});
}
// Read bounded JSON without trusting Content-Length alone.
export async function readAiInput(request:Request,maxBytes:number){
    if(Number(request.headers.get('content-length'))>maxBytes)throw Error('Entrada acima do limite.');
    const reader=request.body?.getReader();
    if(!reader)throw Error('Entrada ausente.');
    let size=0;const parts:Uint8Array[]=[];
    try{
        while(true){
            const {value,done}=await reader.read();if(done)break;
            size+=value.byteLength;
            if(size>maxBytes){await reader.cancel();throw Error('Entrada acima do limite.');}
            parts.push(value);
        }
    }finally{reader.releaseLock();}
    const value=JSON.parse(Buffer.concat(parts).toString('utf8'));
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Entrada inválida.');
    return value;
}
export function externalAiConfig(feature:AiFeature){
    if(!externalAiEnabled(feature))throw Error('Recurso externo não autorizado.');
    const key=process.env.GEMINI_API_KEY;
    const model=process.env.CRM_GEMINI_MODEL;
    if(!key||!model||!/^gemini-[a-z0-9.-]{1,80}$/.test(model))throw Error('Provedor de IA não configurado.');
    return {key,model};
}
export async function generateExternalJson(feature:AiFeature,prompt:string,maxOutputTokens:number){
    const {key,model}=externalAiConfig(feature);
    if(prompt.length>50000||!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>4096)throw Error('Limite de IA excedido.');
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
        method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(30000),
        body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',maxOutputTokens}})
    });
    if(!response.ok)throw Error('Resposta do provedor indisponível.');
    const raw=await response.text();
    if(raw.length>100000)throw Error('Resposta do provedor acima do limite.');
    const responseBody=JSON.parse(raw);
    const candidate=responseBody?.candidates?.[0];
    const value=candidate?.content?.parts?.[0]?.text;
    if(candidate?.finishReason!=='STOP'||typeof value!=='string'||value.length>25000)throw Error('Resposta do provedor incompleta.');
    return JSON.parse(value) as unknown;
}
