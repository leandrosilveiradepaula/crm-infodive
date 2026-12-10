'use client';
import { useState,useEffect,useRef } from 'react';
import { EmailSidebar } from './EmailSidebar';
import { EmailList } from './EmailList';
import { EmailDetail } from './EmailDetail';
import { ContactSuggestionsWidget } from './ContactSuggestionsWidget';
import { ComposeEmailModal } from './ComposeEmailModal';
import { cn } from '@/lib/utils';
import { ConnectEmailButton } from '@/components/settings/ConnectEmailButton';
import { MailRevocationLink } from './MailRevocationLink';
import { disconnectMailbox as requestDisconnect,getMailMessage,listMailMessages,refreshMailContactSuggestions } from '@/api-clients/mail';
import { RpcClientError } from '@/api-clients/rpc-client';
import { Button } from '@/components/ui/button';
import { WorkspacePanel, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';
import { ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { AlertCircle } from 'lucide-react';
import type { MailFolder,MailSummary,MailMessage,MailProfile } from '@crm/back/contracts/mail';
import { toast } from 'sonner';

const NEEDS_AUTH='needs_auth';
const isNotConnected=(error:unknown)=>error instanceof RpcClientError&&error.code==='CRM_MAIL_NOT_CONNECTED';
const errorMessage=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;

export function EmailConnectionRequired(){
    return <WorkspacePanel className="ds-mail-connection space-y-3">
        <div className="grid size-12 place-items-center rounded-[var(--radius-control)] bg-info-subtle"><AlertCircle className="size-6 text-foreground" aria-hidden="true"/></div>
        <WorkspacePanelHeader title="Conecte sua conta Office 365" />
        <p className="ds-type-body text-muted-foreground max-w-md">O CRM só acessa seu e-mail se você conectar. A Microsoft vai pedir permissão para ler e enviar mensagens da mesma conta que você usa para entrar.</p>
        <ConnectEmailButton />
    </WorkspacePanel>;
}

export function EmailClient(){
    const [folder,setFolder]=useState<MailFolder>('inbox');
    const [selected,setSelected]=useState<string|null>(null);
    const [emails,setEmails]=useState<MailSummary[]>([]);
    const [message,setMessage]=useState<MailMessage|null>(null);
    const [loading,setLoading]=useState(true);
    const [detailLoading,setDetailLoading]=useState(false);
    const [error,setError]=useState('');
    const [detailError,setDetailError]=useState('');
    const [hasMore,setHasMore]=useState(false);
    const [nextCursor,setNextCursor]=useState<string|null>(null);
    const [pages,setPages]=useState<(string|null)[]>([null]);
    const currentCursor=pages[pages.length-1];
    const [profile,setProfile]=useState<MailProfile|null>(null);
    const [disconnecting,setDisconnecting]=useState(false);
    const [revision,setRevision]=useState(0);
    const [suggestionRevision,setSuggestionRevision]=useState(0);
    const [syncing,setSyncing]=useState(false);
    const syncLock=useRef(false);
    const [compose,setCompose]=useState<{email:string;subject:string}|true|null>(null);
    const readingPane=useRef<HTMLDivElement>(null);
    const messageOpener=useRef<HTMLElement|null>(null);
    function openMessage(id:string){messageOpener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setSelected(id);}
    function closeMessage(){setSelected(null);requestAnimationFrame(()=>messageOpener.current?.focus());}
    useEffect(()=>{if(selected&&window.matchMedia('(max-width: 1023px)').matches)readingPane.current?.focus();},[selected]);
    function chooseFolder(next:MailFolder){setSelected(null);setMessage(null);setPages([null]);setFolder(next);setRevision(n=>n+1);}
    function refreshMessages(){setPages([null]);setRevision(n=>n+1);}
    useEffect(()=>{
        // A late answer for a folder or page the user already left is ignored.
        let stale=false;
        setLoading(true);setError('');setEmails([]);setHasMore(false);setNextCursor(null);setSelected(null);setMessage(null);
        if(!currentCursor)setProfile(null);
        listMailMessages({folder,...(currentCursor?{cursor:currentCursor}:{})})
            .then(page=>{
                if(stale)return;
                setEmails(page.emails);setHasMore(page.hasMore);setNextCursor(page.nextCursor);setProfile(page.account);
            })
            .catch(err=>{if(!stale)setError(isNotConnected(err)?NEEDS_AUTH:errorMessage(err,'Consulta indisponível.'));})
            .finally(()=>{if(!stale)setLoading(false);});
        return ()=>{stale=true;};
    },[folder,revision,currentCursor]);
    useEffect(()=>{
        if(!selected){setDetailLoading(false);return;}
        let stale=false;
        setMessage(null);setDetailError('');setDetailLoading(true);
        getMailMessage(selected)
            .then(opened=>{if(!stale)setMessage(opened);})
            .catch(err=>{
                if(stale)return;
                if(isNotConnected(err))setError(NEEDS_AUTH);
                else setDetailError(errorMessage(err,'Mensagem indisponível.'));
            })
            .finally(()=>{if(!stale)setDetailLoading(false);});
        return ()=>{stale=true;};
    },[selected]);
    async function refreshSuggestions(){
        if(syncLock.current)return;
        syncLock.current=true;setSyncing(true);
        try{
            const {created}=await refreshMailContactSuggestions();
            setSuggestionRevision(n=>n+1);
            toast.success(created+' nova(s) sugestão(ões) registrada(s).');
        }catch(err){
            if(isNotConnected(err))setError(NEEDS_AUTH);
            else toast.error(errorMessage(err,'Não foi possível atualizar as sugestões.'));
        }
        finally{syncLock.current=false;setSyncing(false);}
    }
    async function disconnectMailbox(){
        if(disconnecting)return;
        setDisconnecting(true);
        try{
            await requestDisconnect();
            setCompose(null);setMessage(null);setEmails([]);setProfile(null);
            // A full navigation removes any stale in-memory mailbox state.
            window.location.assign('/inbox?mail_disconnected=1');
        }catch{toast.error('Não foi possível desconectar a conta.');setDisconnecting(false);}
    }
    if(error===NEEDS_AUTH)return <div className="space-y-3"><EmailConnectionRequired/><Button variant="outline" disabled={disconnecting} onClick={disconnectMailbox}>Desconectar conta</Button></div>;
    return <div className="space-y-3">
        <WorkspacePanel className="ds-mail-account flex flex-wrap items-center justify-between gap-[var(--ds-card-gap)]">
            <div className="min-w-0 break-words">
                <h2 className="ds-type-section-title">Conta Microsoft</h2>
                {profile?<><p className="text-body-ui">{profile.displayName}{profile.email?' · '+profile.email:''}</p>
                    {!profile.email&&profile.userPrincipalName&&<p className="text-metadata-ui text-muted-foreground">Identidade: {profile.userPrincipalName}</p>}</>:
                    <p className="text-body-ui text-muted-foreground">Identidade ainda não confirmada nesta consulta.</p>}
                <p className="text-metadata-ui text-muted-foreground">Desconectar apaga o acesso guardado no CRM. A autorização na Microsoft você revoga em <MailRevocationLink/>.</p>
            </div>
            <Button variant="outline" disabled={disconnecting} onClick={disconnectMailbox}>{disconnecting?'Desconectando...':'Desconectar conta'}</Button>
        </WorkspacePanel>
        <div className="flex flex-wrap items-center gap-2 xl:hidden">
            <ThemeSelect aria-label="Pasta de e-mail" value={folder} onChange={e=>chooseFolder(e.target.value as MailFolder)}>
                <option value="inbox">Entrada</option><option value="sent">Enviados</option><option value="drafts">Rascunhos</option><option value="spam">Spam</option><option value="trash">Lixeira</option>
            </ThemeSelect>
            <Button disabled={loading||!!error} onClick={()=>setCompose(true)}>Nova Mensagem</Button>
        </div>
        <div data-slot="operational-split" data-qa-region="mail-workspace" className="ds-mail-workspace flex bg-card rounded-[var(--radius-panel)] border border-border overflow-hidden">
            <div className="hidden xl:block shrink-0"><EmailSidebar selectedFolder={folder} onSelectFolder={chooseFolder} onCompose={()=>{if(!loading&&!error)setCompose(true);}}/></div>
            <div role="region" aria-label="Lista de mensagens" data-slot="operational-queue" className={cn('ds-mail-list-pane flex flex-col shrink-0 min-w-0 min-h-0 border-border',selected?'hidden lg:flex':'flex')}>
                <div className="ds-mail-list-tools p-2 space-y-2 border-b border-border">
                    <Button variant="outline" size="sm" disabled={loading||disconnecting} onClick={refreshMessages}>Atualizar mensagens</Button>
                    {folder==='inbox'&&<Button variant="outline" size="sm" disabled={syncing||loading||!!error} onClick={refreshSuggestions}>{syncing?'Atualizando sugestões...':'Atualizar sugestões de contatos'}</Button>}
                    {folder==='inbox'&&!loading&&!error&&<ContactSuggestionsWidget key={suggestionRevision}/>}
                    {!loading&&!error&&<div className="flex flex-wrap items-center gap-2" aria-label="Paginação de mensagens">
                        <p role="status" className="text-metadata-ui text-muted-foreground">Página {pages.length} · {emails.length} mensagem(ns)</p>
                        <Button variant="outline" size="sm" disabled={pages.length===1||disconnecting} onClick={()=>setPages(prev=>prev.slice(0,-1))}>Anterior</Button>
                        <Button variant="outline" size="sm" disabled={!nextCursor||disconnecting} onClick={()=>{if(nextCursor)setPages(prev=>[...prev,nextCursor]);}}>Próxima</Button>
                    </div>}
                    {!loading&&!error&&hasMore&&!nextCursor&&<p role="status" className="text-metadata-ui text-muted-foreground">Há outras mensagens, mas a Microsoft retornou uma continuação indisponível. Atualize as mensagens.</p>}
                    {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
                </div>
                <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    {loading?<p role="status" className="p-4 text-body-ui text-muted-foreground">Carregando mensagens...</p>:!error&&<EmailList emails={emails} selectedEmailId={selected} onSelectEmail={openMessage}/>}
                </div>
            </div>
            <div ref={readingPane} tabIndex={-1} role="region" aria-label="Leitura de mensagem" className={cn('ds-mail-reading-pane flex-1 min-w-0 min-h-0 bg-card',selected?'block':'hidden lg:block')}>
                {detailLoading||detailError?<div className="p-4 space-y-3">
                    <Button variant="outline" onClick={closeMessage}>Voltar</Button>
                    <p role={detailError?'alert':'status'} className="text-body-ui">{detailError||'Abrindo mensagem...'}</p>
                </div>:<EmailDetail email={message?.id===selected?message:null} onBack={closeMessage}
                    onReply={folder==='inbox'&&message?.sender.email?()=>setCompose({email:message.sender.email,subject:message.subject}):undefined}/>}
            </div>
        </div>
        {compose&&<ComposeEmailModal isOpen={true} replyTo={compose===true?undefined:compose}
            onClose={()=>setCompose(null)} onAccepted={()=>{if(folder==='sent')refreshMessages();}}/>}
    </div>;
}
