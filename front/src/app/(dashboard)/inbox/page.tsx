import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import {cookies} from 'next/headers';
import {EmailClient,EmailConnectionRequired} from '@/components/email/EmailClient';
import {PageHeader} from '@/components/layout/PageHeader';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
import {requireSessionContext} from '@crm/back/lib/auth-server';
import {MAIL_COOKIES,validMailTokens} from '@crm/back/lib/mail-binding';
import {runWithNextContext} from '@/lib/next-request-adapter';
export const dynamic='force-dynamic';

export default async function InboxPage({searchParams}:{searchParams:Promise<{mail_error?:string|string[]}>}){
    const query=await searchParams;
    let connected:boolean;
    try{
        connected=await runWithNextContext(async()=>{
            const ctx=await requireSessionContext();
            const store=await cookies();
            return validMailTokens(ctx,store.get(MAIL_COOKIES.binding)?.value,
                store.get(MAIL_COOKIES.access)?.value,store.get(MAIL_COOKIES.refresh)?.value,store.get(MAIL_COOKIES.connection)?.value);
        });
    }catch{
        return <WorkspaceFrame><PageHeader title="Caixa de Entrada"/>
            <UnavailableWorkspaceState description="Não foi possível verificar a sessão e a conexão de e-mail."/></WorkspaceFrame>;
    }
    return <WorkspaceFrame className="flex-1">
        <PageHeader title="Caixa de Entrada" description="Gerencie suas mensagens da conta Microsoft vinculada."/>
        {query.mail_error==='connection'&&<p role="alert" className="rounded-[var(--radius-control)] border border-border bg-card p-3 text-body-ui text-destructive-readable">Não foi possível concluir a conexão Microsoft. Confirme a identidade vinculada ao CRM e tente novamente.</p>}
        {connected?<EmailClient/>:<EmailConnectionRequired/>}
    </WorkspaceFrame>;
}
