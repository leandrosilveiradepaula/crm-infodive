import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';
import type {AuthorizedSessionContext} from './auth-server';
import {getSessionSecret} from './session-secret';
const ttl=15*60;
const linkLimit=8192;
const tokenLimit=16000;
function key(){
    let secret:string;
    try{
        secret=getSessionSecret();
    }catch{
        throw Error('Mail cursor configuration unavailable');
    }
    return createHmac('sha256',secret).update('crm-mail-cursor-key-v1').digest();
}
function associated(ctx:AuthorizedSessionContext,connectionId:string,folder:string){
    if(!/^[a-f0-9]{64}$/.test(connectionId))throw Error('Invalid mailbox connection');
    return Buffer.from(JSON.stringify(['crm-mail-cursor-v1',ctx.userId,ctx.organizationId,connectionId,folder]));
}
// Graph documents the continuation URL as opaque. Preserve its entire query,
// but accept only the known v1.0 delegated mailbox/folder path and HTTPS origin.
export function mailContinuationPath(link:string,folder:string){
    if(typeof link!=='string'||!link||Buffer.byteLength(link)>linkLimit||/[\r\n\\]/.test(link))throw Error('Invalid continuation');
    const url=new URL(link);
    const path=url.pathname.toLowerCase();
    if(url.origin!=='https://graph.microsoft.com'||url.username||url.password||url.hash||
        !['/v1.0/me/mailfolders/'+folder+'/messages',"/v1.0/me/mailfolders('"+folder+"')/messages"].includes(path)||!url.search)
        throw Error('Invalid continuation destination');
    return url.pathname.slice('/v1.0'.length)+url.search;
}
export function sealMailCursor(ctx:AuthorizedSessionContext,connectionId:string,folder:string,link:string){
    mailContinuationPath(link,folder);
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key(),iv);
    cipher.setAAD(associated(ctx,connectionId,folder));
    const encrypted=Buffer.concat([cipher.update(JSON.stringify({exp:Math.floor(Date.now()/1000)+ttl,link}),'utf8'),cipher.final()]);
    return [iv,encrypted,cipher.getAuthTag()].map(b=>b.toString('base64url')).join('.');
}
export function openMailCursor(ctx:AuthorizedSessionContext,connectionId:string,folder:string,token:string){
    if(typeof token!=='string'||token.length>tokenLimit||!/^[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+\.[-_a-zA-Z0-9]+$/.test(token))throw Error('Invalid cursor');
    const [iv,payload,tag]=token.split('.').map(s=>Buffer.from(s,'base64url'));
    if(iv.length!==12||tag.length!==16||payload.length>linkLimit+1024)throw Error('Invalid cursor length');
    const decipher=createDecipheriv('aes-256-gcm',key(),iv);
    decipher.setAAD(associated(ctx,connectionId,folder));
    decipher.setAuthTag(tag);
    const obj=JSON.parse(Buffer.concat([decipher.update(payload),decipher.final()]).toString('utf8'));
    const now=Math.floor(Date.now()/1000);
    if(!Number.isSafeInteger(obj.exp)||obj.exp<=now||obj.exp>now+ttl)throw Error('Expired cursor');
    mailContinuationPath(obj.link,folder);
    return obj.link as string;
}
