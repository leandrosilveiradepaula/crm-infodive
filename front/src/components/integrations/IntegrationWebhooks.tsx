'use client';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import {useId,useRef,useState,type FormEvent} from 'react';
import {useWebhooks} from '@/hooks/useWebhooks';
import {Button} from '@/components/ui/button';
import {WorkspacePanel,WorkspacePanelHeader} from '@/components/layout/WorkspaceComposition';
import {Input} from '@/components/ui/input';
import {Dialog} from '@/components/ui/dialog';
import {useDialogBackgroundInert} from '@/components/ui/useDialogBackgroundInert';
import {FormDialogContent,FormDialogHeader,FormDialogForm,FormDialogFields,FormDialogFooter} from '@/components/layout/FormDialogComposition';
import type {Webhook,WebhookEvent} from '@crm/back/contracts/integration';
const eventOptions:{id:WebhookEvent;label:string}[]=[{id:'deal.created',label:'Oportunidade criada'},{id:'deal.updated',label:'Oportunidade atualizada'}];
export function IntegrationWebhooks({initialWebhooks}:{initialWebhooks:Webhook[]}){
    const {webhooks,loading,error,addWebhook,pause,deleteWebhook,refetch}=useWebhooks(initialWebhooks);
    const [open,setOpen]=useState(false);
    const draftTrigger=useRef<HTMLButtonElement>(null);
    const urlHelpId=useId();
    useDialogBackgroundInert(open);
    const [url,setUrl]=useState('');
    const [events,setEvents]=useState<WebhookEvent[]>(['deal.created']);
    const [busy,setBusy]=useState(false);
    const [feedback,setFeedback]=useState('');
    async function save(event:FormEvent){
        event.preventDefault();if(busy)return;
        setBusy(true);setFeedback('');
        try{await addWebhook({url,events,status:'inactive'});setOpen(false);setUrl('');setFeedback('Rascunho registrado, sem envio externo.');}
        catch(err){setFeedback(err instanceof Error?err.message:'Cadastro não confirmado.');}
        finally{setBusy(false);}
    }
    async function change(row:Webhook,remove:boolean){
        if(busy||!confirm(remove?'Excluir este rascunho sem histórico?':'Marcar este registro como pausado? Não há confirmação de efeitos externos.'))return;
        setBusy(true);setFeedback('');
        try{if(remove)await deleteWebhook(row.id);else await pause(row.id);setFeedback(remove?'Rascunho excluído.':'Registro pausado.');}
        catch(err){setFeedback(err instanceof Error?err.message:'Alteração não confirmada.');}
        finally{setBusy(false);}
    }
    return <section aria-label="Configuração de webhooks" className="space-y-4">
        <WorkspacePanel>
            <WorkspacePanelHeader title="Webhooks" description="Cadastre destinos e eventos em rascunho. O envio externo ainda não foi habilitado; nenhuma entrega é realizada por este módulo." />
            <div className="flex flex-wrap gap-2"><Button ref={draftTrigger} aria-haspopup="dialog" disabled={busy||loading} onClick={()=>{setFeedback('');setOpen(true);}}>Novo rascunho</Button><Button variant="outline" disabled={busy||loading} onClick={refetch}>Atualizar registros</Button></div>
        </WorkspacePanel>
        {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
        {feedback&&!open&&<p role="status" className="text-body-ui">{feedback}</p>}
        {!webhooks.length&&<p className="text-body-ui text-muted-foreground p-4">Nenhum destino registrado.</p>}
        {webhooks.map(row=><WorkspacePanel key={row.id} data-slot="webhook-registration" role="article" className="gap-[var(--ds-card-gap)]">
            <WorkspacePanelHeader title={row.destination} as="h3" />
            <p className="text-body-ui text-muted-foreground">{row.draft?'Rascunho — envio não habilitado':row.status==='inactive'?'Legado pausado':'Legado — conexão não verificada'}</p>
            <p className="text-body-ui">Eventos: {row.events.join(', ')||'Nenhum evento reconhecido'}</p>
            {row.last_triggered&&<p className="text-metadata-ui text-muted-foreground">Último registro histórico: {new Date(row.last_triggered).toLocaleString('pt-BR')} (não verificado)</p>}
            <div className="flex justify-end"><RowActionsMenu label={`Ações do webhook ${row.destination}`} disabled={busy||loading} actions={[
                row.status!=='inactive' && {label:'Pausar registro',onAction:()=>void change(row,false)},
                row.canDelete && {label:'Excluir rascunho',destructive:true,onAction:()=>void change(row,true)}
            ]} /></div>
        </WorkspacePanel>)}
        <Dialog open={open} onOpenChange={value=>{if(!busy)setOpen(value);}}>
            <FormDialogContent width="compact" showCloseButton={!busy}
                onCloseAutoFocus={event=>{
                    event.preventDefault();
                    requestAnimationFrame(()=>{
                        const trigger=draftTrigger.current;
                        if(trigger?.isConnected&&!trigger.disabled&&!trigger.closest('[inert], [aria-hidden="true"]'))trigger.focus({preventScroll:true});
                    });
                }}>
                <FormDialogHeader title="Novo rascunho de webhook" description="Sem envio externo." />
                <FormDialogForm onSubmit={save}>
                    <FormDialogFields>
                    <div className="space-y-1">
                        <label className="block space-y-1 text-label-ui">Endereço HTTPS<Input type="url" aria-describedby={urlHelpId} required maxLength={2048} value={url} onChange={e=>setUrl(e.target.value)} disabled={busy} placeholder="https://sistema.exemplo.com/webhook"/></label>
                        <p id={urlHelpId} className="ds-type-body text-muted-foreground">Use HTTPS, sem credenciais.</p>
                    </div>
                    <fieldset className="space-y-2"><legend className="text-label-ui font-medium">Eventos desejados</legend>{eventOptions.map(option=><label key={option.id} className="flex items-center gap-2 text-body-ui"><input type="checkbox" disabled={busy} checked={events.includes(option.id)} onChange={e=>setEvents(prev=>e.target.checked?[...prev,option.id]:prev.filter(x=>x!==option.id))}/>{option.label}</label>)}</fieldset>
                    {feedback&&<p role="alert" className="text-body-ui text-destructive-readable">{feedback}</p>}
                    </FormDialogFields>
                    <FormDialogFooter><Button variant="ghost" size="lg" type="button" disabled={busy} onClick={()=>setOpen(false)}>Cancelar</Button><Button size="lg" type="submit" disabled={busy||!url.trim()||!events.length}>Salvar rascunho</Button></FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog>
    </section>;
}
