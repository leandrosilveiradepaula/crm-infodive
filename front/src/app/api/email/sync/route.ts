import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextRequest } from 'next/server';
import { createAdminClient } from '@crm/back/lib/supabase/admin';
import { requireMailbox,loadMailboxFolder,loadMailboxProfile,isMailFolder,mailboxResponse,mailboxFailure,MailError,requireSameOriginMailRequest,type MailConnection } from '@crm/back/lib/mail-graph';

async function handleGET(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        mail=await requireMailbox(request);
        const folder=request.nextUrl.searchParams.get('folder')||'inbox';
        if(!isMailFolder(folder))throw new MailError(400,'Pasta não suportada.');
        const page=await loadMailboxFolder(mail,folder);
        const profile=await loadMailboxProfile(mail);
        return mailboxResponse(mail,{...page,profile});
    }catch(error){return mailboxFailure(mail,error,'Não foi possível sincronizar os e-mails.');}
}

// Explicit refresh of contact suggestions. Only the provider sender metadata
// crosses into the CRM, not the message body or an external language model.
async function handlePOST(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        requireSameOriginMailRequest(request);
        mail=await requireMailbox(request);
        const {emails}=await loadMailboxFolder(mail,'inbox');
        const senders=[...new Map(emails.filter((e:{sender:{email:string}})=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.sender.email.trim()))
            .map((e:{sender:{email:string;name:string}})=>[e.sender.email.trim().toLowerCase(),{email:e.sender.email.trim().toLowerCase(),name:e.sender.name}] as const)).values()];
        const {data,error}=await createAdminClient().rpc('crm_ingest_mail_senders',{p_org:mail.ctx.organizationId,p_actor:mail.ctx.userId,p_senders:senders});
        const created = typeof data?.created === 'number' ? data.created : Number.NaN;
        const skipped = typeof data?.skipped === 'number' ? data.skipped : Number.NaN;
        if(error||data?.success!==true||data.processed!==senders.length||!Number.isSafeInteger(created)||!Number.isSafeInteger(skipped)||
            created<0||skipped<0||created+skipped!==data.processed)
            throw new MailError(502,'Gravação das sugestões não confirmada.');
        return mailboxResponse(mail,{success:true,created,skipped,processed:data.processed});
    }catch(error){return mailboxFailure(mail,error,'Não foi possível atualizar as sugestões de contatos.');}
}

export async function GET(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.sync.read', () => handleGET(request)), request);
}

export async function POST(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.sync.contacts', () => handlePOST(request)), request);
}
