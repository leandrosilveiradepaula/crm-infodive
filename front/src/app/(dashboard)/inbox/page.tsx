import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import {EmailClient,EmailConnectionRequired} from '@/components/email/EmailClient';
import {MailRevocationLink} from '@/components/email/MailRevocationLink';
import {PageHeader} from '@/components/layout/PageHeader';
import {UnavailableWorkspaceState} from '@/components/layout/UnavailableWorkspaceState';
import {getMailConnectionStatus} from '@crm/back/api/mail';
import {isMailConnectionErrorReason,MAIL_CONNECTION_ERROR_MESSAGES} from '@crm/back/contracts/mail';
import {runWithNextContext} from '@/lib/next-request-adapter';
export const dynamic='force-dynamic';

export default async function InboxPage({searchParams}:{searchParams:Promise<{mail_error?:string|string[];mail_disconnected?:string|string[]}>}){
    const query=await searchParams;
    let connected:boolean;
    try{
        connected=(await runWithNextContext(getMailConnectionStatus)).connected;
    }catch{
        return <WorkspaceFrame><PageHeader title="Caixa de Entrada"/>
            <UnavailableWorkspaceState description="Não foi possível verificar a sessão e a conexão de e-mail."/></WorkspaceFrame>;
    }
    return <WorkspaceFrame className="flex-1">
        <PageHeader title="Caixa de Entrada" description="Gerencie suas mensagens da conta Microsoft vinculada."/>
        {isMailConnectionErrorReason(query.mail_error)&&<p role="alert" className="rounded-[var(--radius-control)] border border-border bg-card p-3 text-body-ui text-destructive-readable">{MAIL_CONNECTION_ERROR_MESSAGES[query.mail_error]}</p>}
        {query.mail_disconnected==='1'&&!connected&&<p role="status" className="rounded-[var(--radius-control)] border border-border bg-card p-3 text-body-ui">O CRM apagou o acesso ao seu e-mail. Para revogar também a autorização na Microsoft, abra <MailRevocationLink/> e remova o aplicativo do CRM.</p>}
        {connected?<EmailClient/>:<EmailConnectionRequired/>}
    </WorkspaceFrame>;
}
