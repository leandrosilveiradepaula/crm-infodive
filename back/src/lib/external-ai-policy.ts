export const AI_FEATURES=['assistant','lead-enrichment','product-extraction','proposal-content','hardware-specs','company-extraction','signature-extraction','customer-import','model-list','sales-analysis'] as const;
export type AiFeature=typeof AI_FEATURES[number];
export function externalAiEnabled(feature:AiFeature){
    // Preserve the existing explicit opt-in for persisted opportunity analysis.
    if(feature==='sales-analysis')return process.env.CRM_ALLOW_EXTERNAL_DEAL_ANALYSIS==='true';
    const entries=(process.env.CRM_ALLOW_EXTERNAL_AI_FEATURES||'').split(',').map(x=>x.trim());
    return entries.includes(feature);
}
export function externalAiDenied(feature:AiFeature){
    return externalAiEnabled(feature)?null:Response.json({error:'Este recurso de IA externa ainda não foi autorizado. Use o fluxo manual.'},{status:503,headers:{'Cache-Control':'private, no-store'}});
}
export class AiPayloadError extends Error {
    constructor(readonly status:400|413){super(status===413?'Entrada acima do limite.':'Entrada inválida.');}
}
// Count actual bytes before allocating/parsing the full payload, including chunked bodies.
async function boundedText(message:Request|Response,maxBytes:number){
    if(Number(message.headers.get('content-length'))>maxBytes)throw new AiPayloadError(413);
    const reader=message.body?.getReader();
    if(!reader)throw new AiPayloadError(400);
    let size=0;const parts:Uint8Array[]=[];
    try{
        while(true){
            const {value,done}=await reader.read();if(done)break;
            size+=value.byteLength;
            if(size>maxBytes){try{await reader.cancel();}catch{/* retain the limit error */}throw new AiPayloadError(413);}
            parts.push(value);
        }
    }finally{reader.releaseLock();}
    return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts));
}
export async function readAiInput(request:Request,maxBytes:number):Promise<Record<string,unknown>>{
    try{
        const value:unknown=JSON.parse(await boundedText(request,maxBytes));
        if(!value||typeof value!=='object'||Array.isArray(value))throw new AiPayloadError(400);
        return value as Record<string,unknown>;
    }catch(error){if(error instanceof AiPayloadError)throw error;throw new AiPayloadError(400);}
}
export async function readProviderJson(response:Response,maxBytes:number):Promise<unknown>{
    if(!response.ok)throw Error('Resposta do provedor indisponível.');
    try{return JSON.parse(await boundedText(response,maxBytes)) as unknown;}
    catch{throw Error('Resposta do provedor inválida ou acima do limite.');}
}
export function externalAiConfig(feature:AiFeature){
    if(!externalAiEnabled(feature))throw Error('Recurso externo não autorizado.');
    const key=process.env.GEMINI_API_KEY;
    const model=process.env.CRM_GEMINI_MODEL;
    if(!key||!model||!/^gemini-[a-z0-9.-]{1,80}$/.test(model))throw Error('Provedor de IA não configurado.');
    return {key,model};
}
export type AiPart=string|{inlineData:{data:string;mimeType:string}};
const limits:Readonly<Record<AiFeature,{text:number;media:number;tokens:number}>>={
    assistant:{text:50000,media:0,tokens:4096},'proposal-content':{text:50000,media:0,tokens:4096},
    'lead-enrichment':{text:10000,media:0,tokens:2000},'hardware-specs':{text:110000,media:0,tokens:4096},
    'company-extraction':{text:55000,media:4200000,tokens:4096},'signature-extraction':{text:55000,media:4200000,tokens:4096},
    'product-extraction':{text:10000,media:6500000,tokens:8192},'customer-import':{text:330000,media:0,tokens:8192},
    'sales-analysis':{text:100000,media:0,tokens:2000},'model-list':{text:0,media:0,tokens:0},
};
/** One authorized request, one configured model, no fallback or retry. */
export async function generateExternalPartsJson(feature:AiFeature,parts:readonly AiPart[],maxOutputTokens:number):Promise<unknown>{
    const {key,model}=externalAiConfig(feature);
    const limit=limits[feature];
    if(!limit||!Array.isArray(parts)||!parts.length||parts.length>20||!Number.isInteger(maxOutputTokens)||maxOutputTokens<1||maxOutputTokens>limit.tokens)throw Error('Limite de IA excedido.');
    let textBytes=0,mediaBytes=0,mediaCount=0;
    const normalized=parts.map(part=>{
        if(typeof part==='string'){textBytes+=Buffer.byteLength(part,'utf8');return {text:part};}
        const inline=part?.inlineData;
        if(!inline||typeof inline.data!=='string'||!['image/png','image/jpeg','image/webp','image/gif','application/pdf'].includes(inline.mimeType)||!/^[A-Za-z0-9+/]+={0,2}$/.test(inline.data))throw Error('Mídia inválida.');
        mediaBytes+=inline.data.length;mediaCount++;
        return {inlineData:{data:inline.data,mimeType:inline.mimeType}};
    });
    if(textBytes<1||textBytes>limit.text||mediaBytes>limit.media||mediaCount>1)throw Error('Limite de IA excedido.');
    const response=await fetch('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
        method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},cache:'no-store',
        redirect:'error',signal:AbortSignal.timeout(30000),
        body:JSON.stringify({contents:[{parts:normalized}],generationConfig:{responseMimeType:'application/json',candidateCount:1,maxOutputTokens}})
    });
    const body=await readProviderJson(response,limit.tokens>4096?250000:100000);
    const candidates=body&&typeof body==='object'&&'candidates' in body?body.candidates:null;
    if(!Array.isArray(candidates)||candidates.length!==1)throw Error('Resposta do provedor inválida.');
    const candidate=candidates[0] as {finishReason?:unknown;content?:{parts?:unknown}}|null|undefined;
    const output=candidate?.content?.parts;
    const isTextPart=(part:unknown):part is {text:string;thought?:unknown}=>
        Boolean(part)&&typeof part==='object'&&typeof (part as {text?:unknown}).text==='string';
    if(candidate?.finishReason!=='STOP'||!Array.isArray(output)||!output.length||!output.every(isTextPart))throw Error('Resposta do provedor incompleta.');
    const value=output.filter(part=>part.thought!==true).map(part=>part.text).join('');
    if(!value||Buffer.byteLength(value,'utf8')>(limit.tokens>4096?150000:25000))throw Error('Resposta do provedor acima do limite.');
    return JSON.parse(value) as unknown;
}
export async function generateExternalJson(feature:AiFeature,prompt:string,maxOutputTokens:number){
    return generateExternalPartsJson(feature,[prompt],maxOutputTokens);
}
