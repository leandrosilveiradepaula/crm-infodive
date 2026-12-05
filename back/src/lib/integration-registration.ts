import {isIP} from 'node:net';
import {createAdminClient} from './supabase/admin';
import type {AuthorizedSessionContext} from './auth-server';
import type {Integration,ApiKey,Webhook,WebhookDraftInput} from '../contracts/integration';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const knownEvents=['deal.created','deal.updated'];
export function normalizeWebhookDraft(input:WebhookDraftInput){
    if(!input||typeof input.url!=='string'||input.url.length>2048||
        !Array.isArray(input.events)||input.events.length<1||input.events.length>2||
        input.events.some(event=>!knownEvents.includes(event)))
        throw Error('Informe um endereço HTTPS e eventos suportados.');
    let parsed:URL;
    try{parsed=new URL(input.url.trim());}catch{throw Error('Endereço de webhook inválido.');}
    const host=parsed.hostname.toLowerCase();
    if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.search||parsed.hash||parsed.port||
        isIP(host)||host.startsWith('[')||!host.includes('.')||host==='localhost'||host.endsWith('.localhost')||
        host.endsWith('.local')||host.endsWith('.internal')||host.endsWith('.lan')||host.endsWith('.home')||
        parsed.pathname.includes('@')||!/^https:\/\/[a-zA-Z0-9.-]+(?:\/[^\s?#@]*)?$/.test(parsed.href))
        throw Error('Use um endereço HTTPS público sem credenciais, parâmetros, fragmentos ou porta personalizada.');
    // Storage validation only. Future delivery requires independent DNS/SSRF controls.
    return {url:parsed.href,events:[...new Set(input.events)].sort()};
}
function destination(url:unknown){
    try{const parsed=new URL(String(url));return parsed.protocol==='https:'?parsed.origin:'Endereço legado não validado';}
    catch{return 'Endereço legado não validado';}
}
async function rows(table:'integrations'|'api_keys'|'webhooks',columns:string,ctx:AuthorizedSessionContext){
    const {data,error}=await createAdminClient().from(table).select(columns)
        .eq('organization_id',ctx.organizationId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(501);
    const list: unknown[] | null = Array.isArray(data) ? (data as unknown[]) : null;
    if(error||!list||list.length>500||list.some((item)=>{
        if(!item||typeof item!=='object')return true;
        const row=item as Record<string,unknown>;
        return typeof row.id!=='string'||!uuid.test(row.id)||row.organization_id!==ctx.organizationId;
    }))
        throw Error('Não foi possível confirmar a consulta das integrações.');
    return list as Record<string,unknown>[];
}
export async function listIntegrations(ctx:AuthorizedSessionContext):Promise<Integration[]>{
    return (await rows('integrations','id,organization_id,name,provider,status,last_sync,created_at',ctx))
        .map(row=>({
            id:String(row.id),
            name:String(row.name ?? ''),
            provider:String(row.provider ?? ''),
            status:typeof row.status==='string'?row.status:null,
            lastSync:typeof row.last_sync==='string'?row.last_sync:null,
        }));
}
export async function listApiKeys(ctx:AuthorizedSessionContext):Promise<ApiKey[]>{
    return (await rows('api_keys','id,organization_id,name,status,created_at',ctx))
        .map(row=>({
            id:String(row.id),
            name:String(row.name ?? ''),
            status:typeof row.status==='string'?row.status:null,
            created_at:typeof row.created_at==='string'?row.created_at:null,
        }));
}
export async function listWebhooks(ctx:AuthorizedSessionContext):Promise<Webhook[]>{
    return (await rows('webhooks','id,organization_id,url,events,status,created_at,last_triggered,configuration_version',ctx))
        .map(row=>({
            id:String(row.id),
            destination:destination(row.url),
            events:Array.isArray(row.events)?row.events.filter((e:unknown)=>typeof e==='string'&&knownEvents.includes(e)):[],
            status:typeof row.status==='string'?row.status:null,
            created_at:typeof row.created_at==='string'?row.created_at:null,
            last_triggered:typeof row.last_triggered==='string'?row.last_triggered:null,
            draft:row.configuration_version===1,
            canDelete:row.configuration_version===1&&row.status==='inactive'&&row.last_triggered==null,
        }));
}
export async function mutateRegistration(ctx:AuthorizedSessionContext,kind:'integration'|'api_key'|'webhook',
    mode:'disconnect'|'revoke'|'create_draft'|'pause'|'delete_draft',id:string|null,fields:Record<string,unknown>,expected:string){
    if((id===null)!==(mode==='create_draft')||(id!==null&&!uuid.test(id)))throw Error('Registro inválido.');
    const {data,error}=await createAdminClient().rpc('crm_manage_integration_registration',{
        p_org:ctx.organizationId,p_actor:ctx.userId,p_kind:kind,p_mode:mode,p_id:id,p_fields:fields
    });
    if(error||data?.success!==true||data.kind!==kind||data.status!==expected||typeof data.id!=='string'||!uuid.test(data.id)||(id&&data.id!==id))
        throw Error('Alteração não confirmada. Atualize a lista antes de tentar novamente.');
    return {success:true as const,id:data.id,status:expected};
}
