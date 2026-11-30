import {cookies} from 'next/headers';
import {EmailClient,EmailConnectionRequired} from '@/components/email/EmailClient';
import {PageHeader} from '@/components/layout/PageHeader';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
import {requireSessionContext} from '@/lib/auth-server';
import {MAIL_COOKIES,validMailTokens} from '@/lib/mail-binding';
export const dynamic='force-dynamic';

export default async function InboxPage(){
    let connected:boolean;
    try{
        const ctx=await requireSessionContext();
        const store=await cookies();
        connected=validMailTokens(ctx,store.get(MAIL_COOKIES.binding)?.value,
            store.get(MAIL_COOKIES.access)?.value,store.get(MAIL_COOKIES.refresh)?.value);
    }catch{
        return <div className="space-y-6"><PageHeader title="Caixa de Entrada"/>
            <UnavailableWorkspaceState description="Não foi possível verificar a sessão e a conexão de e-mail."/></div>;
    }
    return <div className="flex-1 space-y-6 pb-10">
        <PageHeader title="Caixa de Entrada" description="Gerencie suas mensagens da conta Microsoft vinculada."/>
        {connected?<EmailClient/>:<EmailConnectionRequired/>}
    </div>;
}
