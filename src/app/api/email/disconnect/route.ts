import { observeApi } from '@/lib/operational-telemetry';
import {NextRequest} from 'next/server';
import {requireSessionContext} from '../../../../lib/auth-server';
import {MAIL_COOKIES,mailCookieOptions} from '../../../../lib/mail-binding';
import {requireSameOriginMailRequest,mailboxResponse,mailboxFailure,MailError} from '../../../../lib/mail-graph';

async function handlePOST(request:NextRequest){
    try{
        requireSameOriginMailRequest(request);
        try{await requireSessionContext();}catch{throw new MailError(401,'Sessão do CRM indisponível.');}
        const response=mailboxResponse(undefined,{success:true,disconnected:true,providerRevoked:false});
        for(const name of Object.values(MAIL_COOKIES))response.cookies.set(name,'',mailCookieOptions(0));
        // The connection nonce is issued only by a successful OAuth callback.
        // A late Graph refresh cannot restore a disconnected browser mailbox.
        return response;
    }catch(error){return mailboxFailure(undefined,error,'Não foi possível desconectar a conta Microsoft.');}
}

export async function POST(request:NextRequest) {
    return observeApi('mail.disconnect', () => handlePOST(request));
}
