import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@crm/back/utils/supabase/server';
import { requireSessionContext } from '@crm/back/lib/auth-server';
import { bindMailTokens, MAIL_COOKIES, MAIL_BINDING_TTL, mailCookieOptions, validMailIntent, newMailConnectionId } from '@crm/back/lib/mail-binding';
import { runWithNextContext } from '@/lib/next-request-adapter';

async function handleGET(request:Request){
    const origin=new URL(request.url).origin;
    const result=(ok:boolean)=>{
        const response=NextResponse.redirect(origin+(ok?'/inbox':'/inbox?mail_error=connection'));
        response.cookies.delete(MAIL_COOKIES.intent);
        response.headers.set('Cache-Control','private, no-store');
        return response;
    };
    try{
        const ctx=await requireSessionContext();
        const store=await cookies();
        const code=new URL(request.url).searchParams.get('code');
        // Require a current CRM session and a short-lived server-created intent.
        // PKCE exchange provides the provider's one-time code verification.
        if(!code||!validMailIntent(ctx,store.get(MAIL_COOKIES.intent)?.value))return result(false);
        const client=await createClient();
        const {error,data}=await client.auth.exchangeCodeForSession(code);
        // Do not bind a mailbox from a different Supabase identity to this CRM login.
        const session=data?.session;
        const access=session?.provider_token, refresh=session?.provider_refresh_token;
        if(error||session?.user?.id!==ctx.userId||typeof access!=='string'||!access){
            if(session)await client.auth.signOut({scope:'local'});
            return result(false);
        }
        const current=await requireSessionContext();
        if(current.userId!==ctx.userId||current.organizationId!==ctx.organizationId)return result(false);
        const response=result(true);
        response.cookies.set(MAIL_COOKIES.access,access,mailCookieOptions(3600));
        if(refresh) response.cookies.set(MAIL_COOKIES.refresh,refresh,mailCookieOptions(MAIL_BINDING_TTL));
        else response.cookies.delete(MAIL_COOKIES.refresh);
        const connectionId=newMailConnectionId();
        response.cookies.set(MAIL_COOKIES.connection,connectionId,mailCookieOptions(MAIL_BINDING_TTL));
        response.cookies.set(MAIL_COOKIES.binding,bindMailTokens(ctx,access,refresh,connectionId),mailCookieOptions(MAIL_BINDING_TTL));
        return response;
    }catch{
        console.error('[MailCallback] connection failed');
        return result(false);
    }
}

export async function GET(request:Request){
    return runWithNextContext(() => handleGET(request), request);
}
