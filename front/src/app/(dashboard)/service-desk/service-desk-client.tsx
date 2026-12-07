'use client';

import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import {useState,useRef,useEffect,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {createServiceDeskTicket,getServiceDeskAccountContext,getServiceDeskTicketDetail} from '@/api-clients/service-desk';
import {PageHeader} from '@/components/layout/PageHeader';
import {StatsGrid} from '@/components/layout/StatsGrid';
import {FilterBar,FilterSearch,FilterControls,FilterSelect} from '@/components/layout/FilterBar';
import {WorkspaceFrame,WorkspacePanel,WorkspacePanelHeader} from '@/components/layout/WorkspaceComposition';
import {FormDialogContent,FormDialogHeader,FormDialogForm,FormDialogFields,FormDialogFooter} from '@/components/layout/FormDialogComposition';
import {Button} from '@/components/ui/button';
import {Dialog} from '@/components/ui/dialog';
import {useDialogBackgroundInert} from '@/components/ui/useDialogBackgroundInert';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {ThemeSelect} from '@/components/ui/theme/ThemeComponents';
import {PremiumEmptyState} from '@/components/ui/PremiumEmptyState';
import {Inbox,Plus,Clock,AlertCircle} from 'lucide-react';
import type {ServiceDeskAccountContext,ServiceDeskDetail,ServiceDeskWorkspace} from '@crm/back/contracts/serviceDesk';
import {TicketDetails,statusLabel,priorityLabel,CustomerContext} from './ticket-details';

export function ServiceDeskClient({tickets,accounts}:ServiceDeskWorkspace){
 const router=useRouter();
 const [accountId,setAccountId]=useState('');
 const [contractId,setContractId]=useState('');
 const [context,setContext]=useState<ServiceDeskAccountContext|null>(null);
 const [contextLoading,setContextLoading]=useState(false);
 const [contextError,setContextError]=useState(false);
 const accountSequence=useRef(0);
 const [subject,setSubject]=useState('');
 const [description,setDescription]=useState('');
 const [priority,setPriority]=useState<'low'|'normal'|'high'|'urgent'>('normal');
 const [busy,setBusy]=useState(false);
 const [createOpen,setCreateOpen]=useState(false);
 const [createError,setCreateError]=useState('');
 const createTrigger=useRef<HTMLButtonElement>(null);
 useDialogBackgroundInert(createOpen);
 const createLock=useRef(false);
 const [message,setMessage]=useState('');
 const [search,setSearch]=useState('');
 const [status,setStatus]=useState('all');
 const [slaFilter,setSlaFilter]=useState('all');
 const attentionCount=tickets.filter(t=>t.sla_review?.needs_attention===true).length;
 const escalatedCount=tickets.filter(t=>t.escalations_pending>0).length;
 const [selected,setSelected]=useState<string|null>(null);
 const [detail,setDetail]=useState<ServiceDeskDetail|null>(null);
 const [detailLoading,setDetailLoading]=useState(false);
 const [detailError,setDetailError]=useState(false);
 const detailSequence=useRef(0);
 const detailRegion=useRef<HTMLElement>(null);
 const ticketOpener=useRef<HTMLButtonElement|null>(null);
 useEffect(()=>{if(selected&&!createOpen&&window.matchMedia('(max-width: 1279px)').matches)detailRegion.current?.focus();},[selected,createOpen]);
 useEffect(()=>()=>{accountSequence.current++;detailSequence.current++;},[]);
 const visible=tickets.filter(t=>(status==='all'||t.status===status)&&
   (slaFilter==='all'||(slaFilter==='attention'&&t.sla_review?.needs_attention===true)||(slaFilter==='unconfigured'&&t.sla_review===null)||(slaFilter==='escalated'&&t.escalations_pending>0))&&
   (t.subject+' '+(t.account_name||'')+' '+t.ticket_number).toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR')));
 async function chooseAccount(id:string){
   const sequence=++accountSequence.current;
   setAccountId(id);setContractId('');setContext(null);setContextError(false);setContextLoading(!!id);
   if(!id)return;
   try{const data=await getServiceDeskAccountContext(id);if(sequence===accountSequence.current)setContext(data);}
   catch{if(sequence===accountSequence.current)setContextError(true);}
   finally{if(sequence===accountSequence.current)setContextLoading(false);}
 }
 async function openTicket(id:string){
   const sequence=++detailSequence.current;
   setSelected(id);setDetail(null);setDetailLoading(true);setDetailError(false);
   try{const data=await getServiceDeskTicketDetail(id);if(sequence===detailSequence.current)setDetail(data);}
   catch{if(sequence===detailSequence.current)setDetailError(true);}
   finally{if(sequence===detailSequence.current)setDetailLoading(false);}
 }
 function closeTicket(){detailSequence.current++;setSelected(null);setDetail(null);setDetailLoading(false);setDetailError(false);requestAnimationFrame(()=>{if(ticketOpener.current?.isConnected)ticketOpener.current.focus();else createTrigger.current?.focus();});}
 async function onCreate(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   if(createLock.current||context?.account_id!==accountId||contextLoading||contextError)return;
   createLock.current=true;setBusy(true);setMessage('');setCreateError('');
   try{
     const receipt=await createServiceDeskTicket({accountId,contractId:contractId||null,subject,description,priority});
     accountSequence.current++;setAccountId('');setContractId('');setContext(null);setContextLoading(false);setContextError(false);
     setSubject('');setDescription('');setPriority('normal');setCreateOpen(false);
     setMessage('Chamado #'+receipt.ticket_number+' registrado no CRM.');
     router.refresh();await openTicket(receipt.id);
   }catch{setCreateError('Criação não confirmada. Feche o formulário e atualize a lista antes de repetir a operação.');}
   finally{createLock.current=false;setBusy(false);}
 }
 return <Dialog open={createOpen} onOpenChange={open=>{if(!createLock.current)setCreateOpen(open);}}>
 <WorkspaceFrame>
   <PageHeader title="Service Desk" description="Chamados, atendimento e histórico vinculados aos clientes do CRM.">
     <Button variant="outline" asChild><Link href="/service-desk/knowledge">Base de conhecimento</Link></Button>
     <Button ref={createTrigger} type="button" aria-haspopup="dialog" onClick={()=>setCreateOpen(true)}><Plus aria-hidden="true"/>Novo chamado</Button>
   </PageHeader>
   {message&&<p role="status" className="rounded-[var(--radius-control)] border border-border bg-muted px-3 py-2 text-body-ui text-muted-foreground">{message}</p>}
   <FormDialogContent width="regular" showCloseButton={false}
     onInteractOutside={event=>event.preventDefault()} onEscapeKeyDown={event=>{if(createLock.current)event.preventDefault();}}
     onCloseAutoFocus={event=>{event.preventDefault();requestAnimationFrame(()=>createTrigger.current?.focus());}}>
     <FormDialogHeader title="Novo chamado" description="Rascunho mantido nesta página." />
     <FormDialogForm onSubmit={onCreate} aria-label="Novo chamado">
       <FormDialogFields>
       {createError&&<p role="alert" className="text-body-ui text-destructive-readable">{createError}</p>}
       <label className="text-body-ui font-medium">Cliente do CRM
         <ThemeSelect required value={accountId} onChange={e=>void chooseAccount(e.target.value)} disabled={busy} className="mt-1 w-full">
           <option value="">Selecione</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
         </ThemeSelect>
       </label>
       {contextLoading&&<p role="status" className="text-body-ui text-muted-foreground">Consultando contratos e ativos...</p>}
       {contextError&&<div role="alert" className="space-y-2 text-body-ui"><p>Não foi possível consultar o contexto deste cliente.</p><Button type="button" variant="outline" onClick={()=>chooseAccount(accountId)}>Tentar novamente</Button></div>}
       <label className="text-body-ui font-medium">Contrato de serviço
         <ThemeSelect value={contractId} onChange={e=>setContractId(e.target.value)} disabled={busy||!context||contextLoading} className="mt-1 w-full">
           <option value="">Sem contrato</option>{context?.contracts.filter(c=>c.eligible).map(c=><option key={c.id} value={c.id}>{c.title}</option>)}
         </ThemeSelect>
       </label>
       {context&&<CustomerContext context={context}/>}
       <label className="text-body-ui font-medium">Assunto <Input required minLength={3} maxLength={240} value={subject} disabled={busy} onChange={e=>setSubject(e.target.value)} className="mt-1 w-full"/></label>
       <label className="text-body-ui font-medium">Descrição <Textarea maxLength={5000} value={description} disabled={busy} onChange={e=>setDescription(e.target.value)} className="mt-1 w-full"/></label>
       <label className="text-body-ui font-medium">Prioridade <ThemeSelect value={priority} disabled={busy} onChange={e=>setPriority(e.target.value as typeof priority)} className="mt-1 w-full">
         <option value="low">Baixa</option><option value="normal">Normal</option><option value="high">Alta</option><option value="urgent">Urgente</option>
       </ThemeSelect></label>
       </FormDialogFields>
       <FormDialogFooter>
         <Button type="button" variant="ghost" size="lg" disabled={busy} onClick={()=>setCreateOpen(false)}>Fechar</Button>
         <Button type="submit" size="lg" disabled={busy||contextLoading||contextError||context?.account_id!==accountId||subject.trim().length<3}>{busy?'Registrando...':'Criar chamado'}</Button>
       </FormDialogFooter>
     </FormDialogForm>
   </FormDialogContent>
   <StatsGrid density="directory" items={[
     {label:'Chamados',value:tickets.length,description:'Total na fila',icon:Inbox},
     {label:'Revisão de SLA',value:attentionCount,description:'Requerem atenção',icon:Clock,tone:'warning'},
     {label:'Escalonamentos',value:escalatedCount,description:'Aguardando ciência',icon:AlertCircle,tone:'info'}
   ]}/>
   <FilterBar density="directory"><FilterSearch aria-label="Buscar chamados" placeholder="Buscar assunto, cliente ou número" value={search} onChange={e=>setSearch(e.target.value)}/>
     <FilterControls>
       <FilterSelect aria-label="Filtrar situação dos chamados" value={status} onChange={e=>setStatus(e.target.value)}>
         <option value="all">Todas as situações</option>{['new','open','in_progress','waiting_customer','waiting_third_party','resolved','closed','reopened'].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}
       </FilterSelect>
       <FilterSelect aria-label="Filtrar revisão de SLA" value={slaFilter} onChange={e=>setSlaFilter(e.target.value)}>
         <option value="all">Todos os prazos</option><option value="attention">SLA requer revisão</option><option value="unconfigured">Sem SLA configurado</option><option value="escalated">Escalonamento aguardando ciência</option>
       </FilterSelect>
       <Button variant="outline" size="lg" onClick={()=>router.refresh()}>Atualizar lista</Button>
     </FilterControls></FilterBar>
   <div className="ds-ticket-workspace" data-slot="operational-split" data-selected={Boolean(selected)}>
   <section className="min-w-0" aria-label="Lista de chamados" data-slot="operational-queue">
     <WorkspacePanelHeader title="Chamados" action={<p role="status" className="ds-type-metadata text-muted-foreground">{visible.length} de {tickets.length}</p>} />
     {!visible.length?<PremiumEmptyState icon={Inbox} title="Nenhum chamado" description="Nenhum chamado para os filtros atuais."/>:
       <ul className="rounded-[var(--radius-panel)] border border-border bg-card divide-y divide-border">{visible.map(t=><li key={t.id} data-selected={selected===t.id} className="ds-ticket-row min-w-0">
         <div className="flex items-start justify-between gap-2"><h3 className="ds-type-record min-w-0 break-words"><button type="button" className="focus-ring text-left break-words hover:text-primary" onClick={event=>{ticketOpener.current=event.currentTarget;void openTicket(t.id);}} aria-label={'Abrir chamado '+t.ticket_number} aria-pressed={selected===t.id}>#{t.ticket_number} — {t.subject}</button></h3><RowActionsMenu label={'Ações do chamado '+t.ticket_number} actions={[{label:'Abrir detalhes',ariaLabel:'Abrir chamado '+t.ticket_number,onAction:trigger=>{ticketOpener.current=trigger;void openTicket(t.id);}}]}/></div>
         <p className="ds-type-metadata text-muted-foreground break-words">{t.account_name||'Cliente histórico indisponível'} · {t.contract_title||'Sem contrato identificado'}</p>
         <p className="ds-type-body">{statusLabel(t.status)} · Prioridade {priorityLabel(t.priority)}</p>
         <p className="text-body-ui text-muted-foreground">{t.sla_review===undefined?'Consulta de SLA indisponível':t.sla_review===null?'Sem SLA configurado':t.sla_review.needs_attention?'SLA requer revisão':'Sem pendência de revisão identificada'}</p>
         {t.escalations_pending>0&&<p className="text-body-ui font-medium text-foreground">{t.escalations_pending} escalonamento(s) aguardando ciência</p>}
       </li>)}</ul>}
   </section>
   {selected&&<section ref={detailRegion} tabIndex={-1} aria-label="Detalhes do chamado" className="min-w-0 space-y-3">
     {detailLoading?<WorkspacePanel><p role="status">Consultando chamado...</p></WorkspacePanel>:detailError?<WorkspacePanel role="alert"><p>Não foi possível consultar o chamado.</p><Button variant="outline" onClick={()=>openTicket(selected)}>Tentar novamente</Button></WorkspacePanel>:
       detail&&<TicketDetails key={detail.id} initial={detail} onChanged={()=>router.refresh()} onClose={closeTicket}/>}
     {(detailLoading||detailError)&&<Button variant="outline" onClick={closeTicket}>Fechar detalhes</Button>}
   </section>}
   </div>
 </WorkspaceFrame></Dialog>;
}
