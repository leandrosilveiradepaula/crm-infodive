import type { AuthorizedSessionContext } from './auth-server';
import { requireRequestActor } from './request-actor';
import { createMailConnectionService, MailReconnectRequiredError } from '../services/MailConnectionService';
import {sealMailCursor,openMailCursor,mailContinuationPath} from './mail-cursor';
import type {MailProfile} from '../contracts/mail';

const GRAPH='https://graph.microsoft.com/v1.0';
export const MAIL_FOLDERS={inbox:'inbox',sent:'sentitems',drafts:'drafts',spam:'junkemail',trash:'deleteditems'} as const;
export type MailFolder=keyof typeof MAIL_FOLDERS;
export const isMailFolder=(s:string):s is MailFolder=>Object.prototype.hasOwnProperty.call(MAIL_FOLDERS,s);
export class MailError extends Error{constructor(readonly status:number,message:string){super(message);}}
export type MailConnection={ctx:AuthorizedSessionContext;connectionId:string;account:MailProfile;access:string;renewed:boolean;renew:()=>Promise<string>};
export function requireSameOriginMailRequest(request:Request){
    const origin=request.headers.get('origin');
    const fetchSite=request.headers.get('sec-fetch-site');
    let expected=new URL(request.url).origin;
    if(process.env.NEXT_PUBLIC_SITE_URL){
        try{expected=new URL(process.env.NEXT_PUBLIC_SITE_URL).origin;}catch{throw new MailError(503,'Configuração do CRM indisponível.');}
    }
    if(!origin||origin!==expected||(fetchSite!==null&&fetchSite!=='same-origin'))throw new MailError(403,'Origem da solicitação não autorizada.');
}
export async function requireMailbox():Promise<MailConnection>{
    let actor;
    try{actor=await requireRequestActor();}catch{throw new MailError(401,'Sessão do CRM indisponível.');}
    const service=createMailConnectionService();
    const read=async(forceRefresh:boolean)=>{
        try{return await service.getAccess(actor,{forceRefresh});}
        catch(error){
            if(error instanceof MailReconnectRequiredError)throw new MailError(401,error.message);
            throw new MailError(502,'Não foi possível consultar a conta Microsoft. Tente novamente.');
        }
    };
    const {accessToken,connectionId,account}=await read(false);
    return {ctx:{userId:actor.userId,organizationId:actor.organizationId},connectionId,account,access:accessToken,
        renewed:false,renew:async()=>(await read(true)).accessToken};
}
export async function graphRequest(mail:MailConnection,path:string,init:RequestInit={}){
    // Fixed Graph origin. Continuations are authenticated and validated separately.
    if((!path.startsWith('/me/')&&!path.startsWith('/me?$select='))||path.includes('\\')||path.split('?')[0].includes('..'))throw new MailError(400,'Consulta de e-mail inválida.');
    const execute=()=>fetch(GRAPH+path,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json','Prefer':'outlook.body-content-type="text"','Authorization':'Bearer '+mail.access}});
    let response=await execute();
    // Only an explicit unauthorized response permits one token refresh/retry.
    // Do not retry timeouts or ambiguous send failures.
    if(response.status===401&&!mail.renewed){mail.access=await mail.renew();mail.renewed=true;response=await execute();}
    if(response.status===401||response.status===403)throw new MailError(response.status,'Reconecte a conta ou revise as permissões Microsoft.');
    if(response.status===429)throw new MailError(429,'Limite temporário da Microsoft. Tente novamente mais tarde.');
    return response;
}
export function mailboxResponse(payload:unknown,status=200){
    return Response.json(payload,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
}
export function mailboxFailure(error:unknown,fallback:string){
    return mailboxResponse({error:error instanceof MailError?error.message:fallback},error instanceof MailError?error.status:502);
}
const bounded=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max):'';
interface RawGraphEmailAddress {
    name?: unknown;
    address?: unknown;
}
interface RawGraphMessage {
    id?: unknown;
    from?: { emailAddress?: RawGraphEmailAddress } | null;
    sender?: { emailAddress?: RawGraphEmailAddress } | null;
    subject?: unknown;
    bodyPreview?: unknown;
    receivedDateTime?: unknown;
    sentDateTime?: unknown;
    createdDateTime?: unknown;
    isRead?: unknown;
    categories?: unknown;
    hasAttachments?: unknown;
}
export function normalizeMail(input: unknown){
    const row = (input && typeof input === 'object' ? input : {}) as RawGraphMessage;
    const rawDate = row.receivedDateTime ?? row.sentDateTime ?? row.createdDateTime;
    if(typeof row.id!=='string'||!row.id||row.id.length>2048||typeof rawDate!=='string'||!Number.isFinite(Date.parse(rawDate)))
        throw new MailError(502,'A Microsoft retornou uma mensagem inválida.');
    const sender: RawGraphEmailAddress = row.from?.emailAddress??row.sender?.emailAddress??{};
    return {id:row.id,sender:{name:bounded(sender.name,500)||bounded(sender.address,320)||'Remetente indisponível',email:typeof sender.address==='string'&&sender.address.length<=320?sender.address:'',avatar:''},
        subject:bounded(row.subject,1000)||'(Sem assunto)',preview:bounded(row.bodyPreview,1000),
        date:rawDate,read:row.isRead===true,
        labels:Array.isArray(row.categories)?row.categories.filter((x:unknown): x is string => typeof x==='string').slice(0,30).map((x)=>x.slice(0,100)):[],
        hasAttachment:row.hasAttachments===true};
}
const fields='id,from,sender,subject,bodyPreview,receivedDateTime,sentDateTime,createdDateTime,isRead,categories,hasAttachments';
export async function loadMailboxFolder(mail:MailConnection,folder:MailFolder,cursor?:string){
    if(!isMailFolder(folder))throw new MailError(400,'Pasta não suportada.');
    const canonical=MAIL_FOLDERS[folder];
    let path='/me/mailFolders/'+canonical+'/messages?$top=30&$select='+fields+'&$orderby=receivedDateTime%20desc';
    if(cursor!==undefined){
        try{path=mailContinuationPath(openMailCursor(mail.ctx,mail.connectionId,canonical,cursor),canonical);}
        catch{throw new MailError(400,'Página expirada ou inválida. Atualize as mensagens.');}
    }
    const res=await graphRequest(mail,path);
    if(res.status!==200)throw new MailError(502,'Não foi possível carregar a pasta Microsoft.');
    const data=await res.json();
    if(!Array.isArray(data.value)||data.value.length>30)throw new MailError(502,'Lista de mensagens inválida.');
    const emails:ReturnType<typeof normalizeMail>[]=data.value.map(normalizeMail);
    if(new Set(emails.map((row:ReturnType<typeof normalizeMail>)=>row.id)).size!==emails.length)throw new MailError(502,'Lista de mensagens inconsistente.');
    const next=data['@odata.nextLink'];
    if(next!==undefined&&next!==null&&typeof next!=='string')throw new MailError(502,'Continuação de mensagens inválida.');
    let nextCursor:string|null=null;
    if(typeof next==='string'&&next){
        try{
            mailContinuationPath(next,canonical);
            nextCursor=sealMailCursor(mail.ctx,mail.connectionId,canonical,next);
        }catch{/* Keep the real page visible; do not follow an unknown destination. */}
    }
    return {emails,hasMore:typeof next==='string'&&next.length>0,nextCursor};
}
export async function loadMailboxMessage(mail:MailConnection,id:string){
    // Opaque Graph IDs are encoded as one path segment, not concatenated URLs.
    if(!id||id.length>2048||!/^[A-Za-z0-9_+=/-]+$/.test(id))throw new MailError(400,'Mensagem inválida.');
    const response=await graphRequest(mail,'/me/messages/'+encodeURIComponent(id)+'?$select='+fields+',body');
    if(response.status===404)throw new MailError(404,'Mensagem não encontrada.');
    if(response.status!==200)throw new MailError(502,'Não foi possível abrir a mensagem.');
    const row=await response.json();
    if(row.id!==id||typeof row.body?.content!=='string')throw new MailError(502,'Conteúdo da mensagem indisponível.');
    // Never render HTML. A provider ignoring Prefer fails explicitly.
    if(String(row.body.contentType).toLowerCase()!=='text')throw new MailError(502,'O provedor não retornou o formato de texto solicitado.');
    const text=row.body.content;
    return {...normalizeMail(row),body:text.slice(0,200000),truncated:text.length>200000};
}
