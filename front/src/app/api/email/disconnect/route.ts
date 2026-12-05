import { observeApi } from '@crm/back/lib/operational-telemetry';
import { runWithNextContext } from '@/lib/next-request-adapter';
import {NextRequest} from 'next/server';
import {requireSessionContext} from '@crm/back/lib/auth-server';
import {MAIL_COOKIES,mailCookieOptions} from '@crm/back/lib/mail-binding';
import {requireSameOriginMailRequest,mailboxResponse,mailboxFailure,MailError,serializeMailCookie} from '@crm/back/lib/mail-graph';

async function handlePOST(request:NextRequest){
    try{
        requireSameOriginMailRequest(request);
        try{await requireSessionContext();}catch{throw new MailError(401,'Sessão do CRM indisponível.');}
        const response=mailboxResponse(undefined,{success:true,disconnected:true,providerRevoked:false});
        for(const name of Object.values(MAIL_COOKIES))response.headers.append('Set-Cookie',serializeMailCookie(name,'',mailCookieOptions(0)));
        // The connection nonce is issued only by a successful OAuth callback.
        // A late Graph refresh cannot restore a disconnected browser mailbox.
        return response;
    }catch(error){return mailboxFailure(undefined,error,'Não foi possível desconectar a conta Microsoft.');}
}

export async function POST(request:NextRequest) {
    return runWithNextContext(() => observeApi('mail.disconnect', () => handlePOST(request)), request);
}
