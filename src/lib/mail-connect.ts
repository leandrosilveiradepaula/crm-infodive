import { cookies } from 'next/headers';
import { createClient } from '../utils/supabase/server';
import { requireSessionContext } from './auth-server';
import { createMailIntent, MAIL_COOKIES, MAIL_INTENT_TTL, mailCookieOptions } from './mail-binding';

export async function beginMailboxConnection(){
    const ctx=await requireSessionContext();
    const siteUrl=process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV==='production'?'':'http://localhost:3000');
    const site=new URL(siteUrl);
    if(site.username||site.password||site.search||site.hash||site.pathname!=='/'||
        (site.protocol!=='https:'&&!(process.env.NODE_ENV!=='production'&&site.protocol==='http:'&&['localhost','127.0.0.1'].includes(site.hostname))))
        throw new Error('Endereço do CRM inválido.');
    const client=await createClient();
    const {data,error}=await client.auth.signInWithOAuth({provider:'azure',options:{
        scopes:'Mail.Read Mail.Send User.Read offline_access',redirectTo:site.origin+'/auth/callback?next=/inbox',
        queryParams:{prompt:'select_account'}
    }});
    if(error||!data.url)throw new Error('Não foi possível iniciar a conexão Microsoft.');
    const store=await cookies();
    store.set(MAIL_COOKIES.intent,createMailIntent(ctx),mailCookieOptions(MAIL_INTENT_TTL));
    return data.url;
}
