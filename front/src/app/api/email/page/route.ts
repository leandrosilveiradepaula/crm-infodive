import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import {NextRequest} from 'next/server';
import {requireMailbox,loadMailboxFolder,isMailFolder,mailboxResponse,mailboxFailure,requireSameOriginMailRequest,MailError} from '@crm/back/lib/mail-graph';

async function handlePOST(request:NextRequest){
    try{
        requireSameOriginMailRequest(request);
        const mail=await requireMailbox();
        if(Number(request.headers.get('content-length'))>18000)throw new MailError(413,'Página inválida.');
        const raw=await request.text();
        if(raw.length>18000)throw new MailError(413,'Página inválida.');
        let body;
        try{body=JSON.parse(raw);}catch{throw new MailError(400,'Página inválida.');}
        if(typeof body?.folder!=='string'||!isMailFolder(body.folder)||typeof body.cursor!=='string'||!body.cursor||body.cursor.length>16000)
            throw new MailError(400,'Página inválida.');
        return mailboxResponse(await loadMailboxFolder(mail,body.folder,body.cursor));
    }catch(error){return mailboxFailure(error,'Não foi possível carregar esta página. Atualize as mensagens.');}
}

export async function POST(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.page', () => handlePOST(request)), request);
}
