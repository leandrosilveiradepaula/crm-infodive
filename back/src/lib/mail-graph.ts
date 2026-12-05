import { requireSessionContext,type AuthorizedSessionContext } from './auth-server';
import { tryGetRequestContext } from './request-context';
import { refreshMicrosoftToken } from './microsoft-auth';
import { bindMailTokens,validMailTokens,MAIL_COOKIES,MAIL_BINDING_TTL,mailCookieOptions } from './mail-binding';
import {sealMailCursor,openMailCursor,mailContinuationPath} from './mail-cursor';
import type {MailProfile} from '../contracts/mail';

function readRequestCookie(request:Request,name:string):string|undefined{
    const header=request.headers.get('cookie');
    if(header){
        for(const part of header.split(';')){
            const eq=part.indexOf('=');
            if(eq===-1)continue;
            const key=part.slice(0,eq).trim();
            if(key!==name)continue;
            const raw=part.slice(eq+1).trim();
            try{return decodeURIComponent(raw);}catch{return raw;}
        }
    }
    return tryGetRequestContext()?.getCookie(name);
}
export function serializeMailCookie(name:string,value:string,options:ReturnType<typeof mailCookieOptions>):string{
    const parts=[`${name}=${encodeURIComponent(value)}`,`Path=${options.path}`];
    if(Number.isFinite(options.maxAge))parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
    if(options.httpOnly)parts.push('HttpOnly');
    if(options.secure)parts.push('Secure');
    if(options.sameSite)parts.push(`SameSite=${options.sameSite.charAt(0).toUpperCase()+options.sameSite.slice(1)}`);
    return parts.join('; ');
}

const GRAPH='https://graph.microsoft.com/v1.0';
export const MAIL_FOLDERS={inbox:'inbox',sent:'sentitems',drafts:'drafts',spam:'junkemail',trash:'deleteditems'} as const;
export type MailFolder=keyof typeof MAIL_FOLDERS;
export const isMailFolder=(s:string):s is MailFolder=>Object.prototype.hasOwnProperty.call(MAIL_FOLDERS,s);
export class MailError extends Error{constructor(readonly status:number,message:string){super(message);}}
export type MailConnection={ctx:AuthorizedSessionContext;connectionId:string;access?:string;refresh?:string;changed:boolean;expiresIn?:number};
export function requireSameOriginMailRequest(request:Request){
    const origin=request.headers.get('origin');
    const fetchSite=request.headers.get('sec-fetch-site');
    let expected=new URL(request.url).origin;
    if(process.env.NEXT_PUBLIC_SITE_URL){
        try{expected=new URL(process.env.NEXT_PUBLIC_SITE_URL).origin;}catch{throw new MailError(503,'Configuração do CRM indisponível.');}
    }
    if(!origin||origin!==expected||(fetchSite!==null&&fetchSite!=='same-origin'))throw new MailError(403,'Origem da solicitação não autorizada.');
}
export async function requireMailbox(request:Request):Promise<MailConnection>{
    let ctx;
    try{ctx=await requireSessionContext();}catch{throw new MailError(401,'Sessão do CRM indisponível.');}
    const access=readRequestCookie(request,MAIL_COOKIES.access);
    const refresh=readRequestCookie(request,MAIL_COOKIES.refresh);
    const connectionId=readRequestCookie(request,MAIL_COOKIES.connection);
    if(!connectionId||!validMailTokens(ctx,readRequestCookie(request,MAIL_COOKIES.binding),access,refresh,connectionId))
        throw new MailError(401,'Reconecte sua conta Office 365.');
    return {ctx,connectionId,access,refresh,changed:false};
}
async function renew(mail:MailConnection){
    if(!mail.refresh)throw new MailError(401,'Reconecte sua conta Office 365.');
    try{
        const result=await refreshMicrosoftToken(mail.refresh);
        if(typeof result.accessToken!=='string'||!result.accessToken)throw new Error('Invalid refresh');
        mail.access=result.accessToken;
        mail.refresh=result.refreshToken;
        mail.expiresIn=Number(result.expiresIn);
        mail.changed=true;
    }catch{throw new MailError(401,'Reconecte sua conta Office 365.');}
}
export async function graphRequest(mail:MailConnection,path:string,init:RequestInit={}){
    // Fixed Graph origin. Continuations are authenticated and validated separately.
    if((!path.startsWith('/me/')&&!path.startsWith('/me?$select='))||path.includes('\\')||path.split('?')[0].includes('..'))throw new MailError(400,'Consulta de e-mail inválida.');
    if(!mail.access)await renew(mail);
    const execute=()=>fetch(GRAPH+path,{...init,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Content-Type':'application/json','Prefer':'outlook.body-content-type="text"','Authorization':'Bearer '+mail.access}});
    let response=await execute();
    // Only an explicit unauthorized response permits one token refresh/retry.
    // Do not retry timeouts or ambiguous send failures.
    if(response.status===401&&!mail.changed){await renew(mail);response=await execute();}
    if(response.status===401||response.status===403)throw new MailError(response.status,'Reconecte a conta ou revise as permissões Microsoft.');
    if(response.status===429)throw new MailError(429,'Limite temporário da Microsoft. Tente novamente mais tarde.');
    return response;
}
export function mailboxResponse(mail:MailConnection|undefined,payload:unknown,status=200){
    const headers=new Headers({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});
    if(mail?.changed&&mail.access){
        headers.append('Set-Cookie',serializeMailCookie(MAIL_COOKIES.access,mail.access,mailCookieOptions(Math.max(1,Math.min(3600,Math.floor(mail.expiresIn||3600)-30)))));
        if(mail.refresh)headers.append('Set-Cookie',serializeMailCookie(MAIL_COOKIES.refresh,mail.refresh,mailCookieOptions(MAIL_BINDING_TTL)));
        else headers.append('Set-Cookie',serializeMailCookie(MAIL_COOKIES.refresh,'',mailCookieOptions(0)));
        headers.append('Set-Cookie',serializeMailCookie(MAIL_COOKIES.binding,bindMailTokens(mail.ctx,mail.access,mail.refresh,mail.connectionId),mailCookieOptions(MAIL_BINDING_TTL)));
    }
    return Response.json(payload,{status,headers});
}
export function mailboxFailure(mail:MailConnection|undefined,error:unknown,fallback:string){
    return mailboxResponse(mail,{error:error instanceof MailError?error.message:fallback},error instanceof MailError?error.status:502);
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
export async function loadMailboxProfile(mail:MailConnection):Promise<MailProfile>{
    const res=await graphRequest(mail,'/me?$select=id,displayName,mail,userPrincipalName');
    if(res.status!==200)throw new MailError(502,'Não foi possível confirmar a identidade Microsoft.');
    const row=await res.json();
    const address=(v:unknown)=>typeof v==='string'&&v.length<=320&&/^[^\s@]+@[^\s@]+$/.test(v)?v:null;
    if(typeof row?.id!=='string'||!row.id||row.id.length>256)throw new MailError(502,'Identidade Microsoft inválida.');
    const email=address(row.mail),userPrincipalName=address(row.userPrincipalName);
    const displayName=bounded(row.displayName,500)||email||userPrincipalName;
    if(!displayName)throw new MailError(502,'Identidade Microsoft indisponível.');
    return {displayName,email,userPrincipalName};
}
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
