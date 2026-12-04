import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AuthorizedSessionContext } from './auth-server';
import { getSessionSecret } from './session-secret';

export const MAIL_COOKIES = { access:'crm_provider_token', refresh:'crm_refresh_token', binding:'crm_mail_binding', intent:'crm_mail_intent', connection:'crm_mail_connection' } as const;
export const MAIL_INTENT_TTL=600;
export const MAIL_BINDING_TTL=30*86400;
const sign=(value:string)=>{
    let secret:string;
    try{
        secret=getSessionSecret();
    }catch{
        throw new Error('Mail security configuration unavailable');
    }
    return createHmac('sha256',secret).update('crm-mail-v1\0'+value).digest('hex');
};
const subject=(ctx:AuthorizedSessionContext)=>ctx.userId+':'+ctx.organizationId;
function equal(a:string,b:string){
    if(!/^[a-f0-9]{64}$/.test(a)||!/^[a-f0-9]{64}$/.test(b))return false;
    return timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));
}
function pack(kind:string,ctx:AuthorizedSessionContext,ttl:number,fields:string[]){
    const payload=[Math.floor(Date.now()/1000)+ttl,...fields].join('.');
    return payload+'.'+sign(kind+'\0'+subject(ctx)+'\0'+payload);
}
function verify(kind:string,ctx:AuthorizedSessionContext,token:string|undefined,n:number,ttl:number){
    if(!token||token.length>600)return null;
    const parts=token.split('.');
    if(parts.length!==n+2)return null;
    const mac=parts.pop()!;
    const expiry=Number(parts[0]),now=Math.floor(Date.now()/1000);
    if(!Number.isSafeInteger(expiry)||expiry<=now||expiry>now+ttl||!equal(mac,sign(kind+'\0'+subject(ctx)+'\0'+parts.join('.'))))return null;
    return parts.slice(1);
}
export function createMailIntent(ctx:AuthorizedSessionContext){
    return pack('intent',ctx,MAIL_INTENT_TTL,[randomBytes(32).toString('hex')]);
}
export function validMailIntent(ctx:AuthorizedSessionContext,token:string|undefined){
    return verify('intent',ctx,token,1,MAIL_INTENT_TTL)!==null;
}
export function newMailConnectionId(){return randomBytes(32).toString('hex');}
export function bindMailTokens(ctx:AuthorizedSessionContext,access:string,refresh:string|null|undefined,connectionId:string){
    if(!access||!/^[a-f0-9]{64}$/.test(connectionId))throw new Error('Missing mailbox connection');
    return pack('binding',ctx,MAIL_BINDING_TTL,[sign('access\0'+access),refresh?sign('refresh\0'+refresh):'-',connectionId]);
}
export function validMailTokens(ctx:AuthorizedSessionContext,binding:string|undefined,access?:string,refresh?:string,connectionId?:string){
    const fields=verify('binding',ctx,binding,3,MAIL_BINDING_TTL);
    if(!fields||(!access&&!refresh)||!connectionId||!equal(fields[2],connectionId))return false;
    return (!access||equal(fields[0],sign('access\0'+access)))&&
        (!refresh||equal(fields[1],sign('refresh\0'+refresh)));
}
export function mailCookieOptions(maxAge:number){
    return {httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax' as const,path:'/',maxAge};
}
