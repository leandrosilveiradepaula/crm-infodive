'use client';
import { useState,useEffect,useRef } from 'react';
import { EmailSidebar } from './EmailSidebar';
import { EmailList } from './EmailList';
import { EmailDetail } from './EmailDetail';
import { ContactSuggestionsWidget } from './ContactSuggestionsWidget';
import { ComposeEmailModal } from './ComposeEmailModal';
import { cn } from '@/lib/utils';
import { ConnectEmailButton } from '@/components/settings/ConnectEmailButton';
import { Button } from '@/components/ui/button';
import { ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { AlertCircle } from 'lucide-react';
import type { MailFolder,MailSummary,MailMessage } from '@/types/mail';
import { toast } from 'sonner';

export function EmailConnectionRequired(){
    return <div className="flex flex-col items-center justify-center bg-card border border-border rounded-[var(--radius-panel)] p-6 text-center space-y-4 sm:p-10">
        <div className="grid size-12 place-items-center rounded-[var(--radius-control)] bg-info-subtle mx-auto"><AlertCircle className="size-6 text-foreground" aria-hidden="true"/></div>
        <h2 className="text-section-title font-semibold">Conecte sua conta Office 365</h2>
        <p className="text-muted-foreground max-w-md">Conecte a identidade Microsoft vinculada ao seu usuário do CRM. Conexões anteriores precisam ser renovadas.</p>
        <ConnectEmailButton />
    </div>;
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
    const [revision,setRevision]=useState(0);
    const [suggestionRevision,setSuggestionRevision]=useState(0);
    const [syncing,setSyncing]=useState(false);
    const syncLock=useRef(false);
    const [compose,setCompose]=useState<{email:string;subject:string}|true|null>(null);
    function chooseFolder(next:MailFolder){setSelected(null);setMessage(null);setFolder(next);}
    useEffect(()=>{
        const controller=new AbortController();
        setLoading(true);setError('');setEmails([]);setHasMore(false);setSelected(null);setMessage(null);
        fetch('/api/email/sync?folder='+encodeURIComponent(folder),{cache:'no-store',signal:controller.signal})
            .then(async res=>{
                if(res.status===401){if(!controller.signal.aborted)setError('needs_auth');return;}
                const data=await res.json();
                if(!res.ok||!Array.isArray(data.emails)||typeof data.hasMore!=='boolean')throw new Error(data.error||'Não foi possível consultar os e-mails.');
                if(!controller.signal.aborted){setEmails(data.emails);setHasMore(data.hasMore);}
            }).catch(err=>{if(!controller.signal.aborted)setError(err instanceof Error?err.message:'Consulta indisponível.');})
            .finally(()=>{if(!controller.signal.aborted)setLoading(false);});
        return ()=>controller.abort();
    },[folder,revision]);
    useEffect(()=>{
        if(!selected){setDetailLoading(false);return;}
        const controller=new AbortController();
        setMessage(null);setDetailError('');setDetailLoading(true);
        fetch('/api/email/message?id='+encodeURIComponent(selected),{cache:'no-store',signal:controller.signal})
            .then(async res=>{
                if(res.status===401){if(!controller.signal.aborted)setError('needs_auth');return;}
                const data=await res.json();
                if(!res.ok||data.message?.id!==selected||typeof data.message?.body!=='string')throw new Error(data.error||'Mensagem indisponível.');
                if(!controller.signal.aborted)setMessage(data.message);
            }).catch(err=>{if(!controller.signal.aborted)setDetailError(err instanceof Error?err.message:'Mensagem indisponível.');})
            .finally(()=>{if(!controller.signal.aborted)setDetailLoading(false);});
        return ()=>controller.abort();
    },[selected]);
    async function refreshSuggestions(){
        if(syncLock.current)return;
        syncLock.current=true;setSyncing(true);
        try{
            const res=await fetch('/api/email/sync',{method:'POST',cache:'no-store'});
            if(res.status===401){setError('needs_auth');return;}
            const data=await res.json();
            if(!res.ok||data.success!==true||!Number.isSafeInteger(data.created))throw new Error(data.error||'Atualização não confirmada.');
            setSuggestionRevision(n=>n+1);
            toast.success(data.created+' nova(s) sugestão(ões) registrada(s).');
        }catch(err){toast.error(err instanceof Error?err.message:'Não foi possível atualizar as sugestões.');}
        finally{syncLock.current=false;setSyncing(false);}
    }
    if(error==='needs_auth')return <EmailConnectionRequired />;
    return <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 md:hidden">
            <ThemeSelect aria-label="Pasta de e-mail" value={folder} onChange={e=>chooseFolder(e.target.value as MailFolder)}>
                <option value="inbox">Entrada</option><option value="sent">Enviados</option><option value="drafts">Rascunhos</option><option value="spam">Spam</option><option value="trash">Lixeira</option>
            </ThemeSelect>
            <Button disabled={loading||!!error} onClick={()=>setCompose(true)}>Nova Mensagem</Button>
        </div>
        <div className="flex bg-card rounded-[var(--radius-panel)] border border-border overflow-hidden h-[calc(100vh-8rem)] shadow-control-ui">
            <div className="hidden md:block"><EmailSidebar selectedFolder={folder} onSelectFolder={chooseFolder} onCompose={()=>{if(!loading&&!error)setCompose(true);}}/></div>
            <div className={cn('w-full md:w-80 lg:w-96 flex flex-col border-r border-border min-w-0',selected?'hidden md:flex':'flex')}>
                <div className="p-3 space-y-2 border-b border-border">
                    <Button variant="outline" size="sm" disabled={loading} onClick={()=>setRevision(n=>n+1)}>Atualizar mensagens</Button>
                    {folder==='inbox'&&<Button variant="outline" size="sm" disabled={syncing||loading||!!error} onClick={refreshSuggestions}>{syncing?'Atualizando sugestões...':'Atualizar sugestões de contatos'}</Button>}
                    {folder==='inbox'&&!loading&&!error&&<ContactSuggestionsWidget key={suggestionRevision}/>}
                    {hasMore&&<p className="text-metadata-ui text-muted-foreground">Exibindo até 30 mensagens recentes. Há outras mensagens na pasta; paginação ainda não disponível.</p>}
                    {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
                </div>
                <div className="flex-1 overflow-y-auto">
                    {loading?<p role="status" className="p-4 text-body-ui text-muted-foreground">Carregando mensagens...</p>:!error&&<EmailList emails={emails} selectedEmailId={selected} onSelectEmail={setSelected}/>}
                </div>
            </div>
            <div className={cn('flex-1 min-w-0 bg-background',selected?'block fixed inset-0 z-50 md:static':'hidden md:block')}>
                {detailLoading||detailError?<div className="p-4 space-y-3">
                    <Button variant="outline" onClick={()=>setSelected(null)}>Voltar</Button>
                    <p role={detailError?'alert':'status'} className="text-body-ui">{detailError||'Abrindo mensagem...'}</p>
                </div>:<EmailDetail email={message?.id===selected?message:null} onBack={()=>setSelected(null)}
                    onReply={folder==='inbox'&&message?.sender.email?()=>setCompose({email:message.sender.email,subject:message.subject}):undefined}/>}
            </div>
        </div>
        {compose&&<ComposeEmailModal isOpen={true} replyTo={compose===true?undefined:compose}
            onClose={()=>setCompose(null)} onAccepted={()=>{if(folder==='sent')setRevision(n=>n+1);}}/>}
    </div>;
}
