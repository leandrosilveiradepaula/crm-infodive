import { observeApi } from '@/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextRequest } from 'next/server';
import { requireMailbox,loadMailboxMessage,mailboxResponse,mailboxFailure,type MailConnection } from '@/lib/mail-graph';
async function handleGET(request:NextRequest){
    let mail:MailConnection|undefined;
    try{
        mail=await requireMailbox(request);
        const message=await loadMailboxMessage(mail,request.nextUrl.searchParams.get('id')||'');
        return mailboxResponse(mail,{message});
    }catch(error){return mailboxFailure(mail,error,'Não foi possível abrir a mensagem.');}
}

export async function GET(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.message', () => handleGET(request)), request);
}
