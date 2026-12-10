import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { NextRequest } from 'next/server';
import { requireMailbox,loadMailboxMessage,mailboxResponse,mailboxFailure } from '@crm/back/lib/mail-graph';
async function handleGET(request:NextRequest){
    try{
        const mail=await requireMailbox();
        const message=await loadMailboxMessage(mail,request.nextUrl.searchParams.get('id')||'');
        return mailboxResponse({message});
    }catch(error){return mailboxFailure(error,'Não foi possível abrir a mensagem.');}
}

export async function GET(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.message', () => handleGET(request)), request);
}
