'use client';
import {useState,useRef,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import {Card,CardContent,CardHeader,CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import {ThemeSelect} from '@/components/ui/theme/ThemeComponents';
import type {ServiceDeskDetail,ServiceDeskAccountContext,ServiceDeskSlaState,ServiceDeskMilestone} from '@/types/serviceDesk';
import {getServiceDeskTicketDetail,getServiceDeskAccountContext,assignServiceDeskTicket,transitionServiceDeskTicket,addServiceDeskComment,recordServiceDeskTime,linkServiceDeskKnowledge,requestServiceDeskAttachmentUpload,completeServiceDeskAttachmentUpload,getServiceDeskAttachmentUrl,acknowledgeServiceDeskEscalation} from './actions';

const statuses:Record<string,string>={new:'Novo',open:'Aberto',in_progress:'Em andamento',waiting_customer:'Aguardando cliente',waiting_third_party:'Aguardando terceiro',resolved:'Resolvido',closed:'Fechado',reopened:'Reaberto'};
const priorities:Record<string,string>={low:'Baixa',normal:'Normal',high:'Alta',urgent:'Urgente'};
const eventNames:Record<string,string>={created:'Abertura',status_changed:'Mudança de situação',assignment_changed:'Atribuição de responsável',comment_created:'Comentário registrado',time_recorded:'Tempo registrado',knowledge_linked:'Artigo vinculado',attachment_added:'Anexo registrado',attachment_registered:'Anexo registrado',sla_escalated:'Escalonamento de SLA',sla_escalation_acknowledged:'Ciência do escalonamento registrada'};
export const statusLabel=(s:string)=>statuses[s]||s;
export const priorityLabel=(s:string)=>priorities[s]||s;
const time=(date:string)=>new Date(date).toLocaleString('pt-BR');
const milestoneLabels:Record<ServiceDeskMilestone,string>={first_response:'Primeira resposta',update:'Atualização',resolution:'Resolução'};
const slaState:Record<ServiceDeskSlaState,string>={pending:'Prazo em aberto',overdue:'Prazo vencido sem registro',recorded_on_time:'Registro no prazo',recorded_late:'Registro após o prazo',review_required:'Revisão manual necessária'};
const transitions:Record<string,string[]>={
 new:['open','in_progress','waiting_customer','waiting_third_party','resolved','closed'],
 open:['in_progress','waiting_customer','waiting_third_party','resolved','closed'],
 in_progress:['open','waiting_customer','waiting_third_party','resolved','closed'],
 waiting_customer:['open','in_progress','waiting_third_party','resolved','closed'],
 waiting_third_party:['open','in_progress','waiting_customer','resolved','closed'],
 resolved:['open','in_progress','closed','reopened'],closed:['reopened'],
 reopened:['open','in_progress','waiting_customer','waiting_third_party','resolved','closed']
};
export function CustomerContext({context}:{context:ServiceDeskAccountContext}){
 return <details className="rounded-[var(--radius-control)] border border-border p-3 text-body-ui">
   <summary className="cursor-pointer focus-ring font-medium">Contratos e ativos do cliente ({context.contracts.length} contratos, {context.assets.length} ativos)</summary>
   <div className="space-y-3 mt-3">
     <h4 className="font-semibold">Contratos de suporte</h4>
     {!context.contracts.length&&<p className="text-muted-foreground">Nenhum contrato cadastrado.</p>}
     {context.contracts.map(c=><div key={c.id} className="border-b border-border pb-2 space-y-1">
       <p className="font-medium break-words">{c.title}</p><p>{c.eligible?'Vigente para novos chamados':'Não elegível para novos chamados'} · {c.status}</p>
       <p>Início: {c.start_date||'Não informado'} · Fim: {c.end_date||'Não informado'}</p>
       {c.coverage_details&&<p className="whitespace-pre-wrap break-words">{c.coverage_details}</p>}
     </div>)}
     <h4 className="font-semibold">Ativos cadastrados</h4>
     {!context.assets.length&&<p className="text-muted-foreground">Nenhum ativo cadastrado.</p>}
     {context.assets.map(a=><div key={a.id} className="border-b border-border pb-2 space-y-1"><p className="font-medium break-words">{a.manufacturer} {a.name_model}</p>
       <p>{a.status} · Garantia: {a.warranty_expires_at||'Não informada'}</p><p>{a.contract_title||'Sem contrato identificado'}</p></div>)}
     <p className="text-metadata-ui text-muted-foreground">O cadastro de contratos e ativos permanece na ficha da empresa, em Pós-venda.</p>
   </div>
 </details>;
}
export function TicketDetails({initial,onChanged,onClose}:{initial:ServiceDeskDetail;onChanged:()=>void;onClose:()=>void}){
 const [ticket,setTicket]=useState(initial);
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 const [feedback,setFeedback]=useState('');
 const [error,setError]=useState(false);
 const [stale,setStale]=useState(false);
 const [next,setNext]=useState('');
 const [assignee,setAssignee]=useState(initial.assignee_id||'');
 const [comment,setComment]=useState('');
 const [visibility,setVisibility]=useState<'internal'|'public'>('internal');
 const [minutes,setMinutes]=useState('');
 const [work,setWork]=useState('');
 const [article,setArticle]=useState('');
 const [file,setFile]=useState<File|null>(null);
 const [fileKey,setFileKey]=useState(0);
 const [context,setContext]=useState<ServiceDeskAccountContext|null>(null);
 const [contextError,setContextError]=useState(false);
 const [contextRevision,setContextRevision]=useState(0);
 useEffect(()=>{
   let active=true;setContext(null);setContextError(false);
   getServiceDeskAccountContext(ticket.account_id).then(data=>{if(active)setContext(data);})
    .catch(()=>{if(active)setContextError(true);});
   return()=>{active=false;};
 },[ticket.account_id,contextRevision]);
 async function refresh(){
   const data=await getServiceDeskTicketDetail(ticket.id);
   setTicket(data);setAssignee(data.assignee_id||'');setNext('');setArticle('');setStale(false);
 }
 async function execute(action:()=>Promise<unknown>,success:string,after?:()=>void){
   if(lock.current||stale)return;
   lock.current=true;setBusy(true);setFeedback('');setError(false);
   let committed=false;
   try{
     await action();committed=true;after?.();onChanged();
     await refresh();setFeedback(success);
   }catch{
     setError(true);setStale(true);
     setFeedback(committed?'Gravação confirmada; não foi possível atualizar a consulta. Recarregue o histórico.':'Operação não confirmada. Consulte o histórico antes de repetir.');
   }finally{lock.current=false;setBusy(false);}
 }
 async function reload(){
   if(lock.current)return;
   lock.current=true;setBusy(true);setFeedback('');setError(false);
   try{await refresh();onChanged();}
   catch{setError(true);setStale(true);setFeedback('Não foi possível atualizar o chamado.');}
   finally{lock.current=false;setBusy(false);}
 }
 async function upload(){
   if(!file)return;
   const selected=file;
   await execute(async()=>{
     const request={ticketId:ticket.id,filename:selected.name,mimeType:selected.type,size:selected.size};
     const signed=await requestServiceDeskAttachmentUpload(request);
     const {createClient}=await import('@supabase/supabase-js');
     const client=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
     const result=await client.storage.from('documents').uploadToSignedUrl(signed.path,signed.token,selected,{contentType:selected.type,upsert:false});
     if(result.error)throw Error('Upload não confirmado');
     return completeServiceDeskAttachmentUpload({...request,path:signed.path});
   },'Anexo registrado.',()=>{setFile(null);setFileKey(k=>k+1);});
 }
 async function download(id:string){
   try{const url=await getServiceDeskAttachmentUrl(id);const link=document.createElement('a');
     link.href=url;link.target='_blank';link.rel='noopener noreferrer';link.click();
   }catch{setError(true);setFeedback('Acesso ao anexo não confirmado.');}
 }
 const disabled=busy||stale;
 const canChoose=ticket.can_assign&&(ticket.can_manage_assignment||!ticket.assignee_id||ticket.assignee_id===ticket.actor_id);
 const assignees=ticket.can_manage_assignment?ticket.assignees:ticket.assignees.filter(a=>a.id===ticket.actor_id);
 return <Card className="min-w-0"><CardHeader><CardTitle className="break-words" role="heading" aria-level={2}>Chamado #{ticket.ticket_number} — {ticket.subject}</CardTitle>
   <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={reload}>Atualizar histórico</Button><Button variant="outline" disabled={busy} onClick={onClose}>Fechar detalhes</Button></div></CardHeader>
  <CardContent className="space-y-5">
   <p className="text-body-ui">{statusLabel(ticket.status)} · Prioridade {priorityLabel(ticket.priority)}</p>
   <p className="text-body-ui">Solicitante: {ticket.requester||'Usuário histórico'} · Responsável: {ticket.assignee||'Não atribuído'}</p>
   {ticket.description&&<p className="whitespace-pre-wrap break-words text-body-ui">{ticket.description}</p>}
   {feedback&&<p role={error?'alert':'status'} className="text-body-ui">{feedback}</p>}
   {context?<CustomerContext context={context}/>:contextError?<div role="alert"><p>Contexto do cliente indisponível.</p><Button variant="outline" onClick={()=>setContextRevision(n=>n+1)}>Consultar novamente</Button></div>:<p role="status" className="text-body-ui">Consultando contexto do cliente...</p>}
   <section aria-label="Prazos do SLA" className="space-y-2 border-t border-border pt-3"><h3 className="text-section-title font-semibold">Prazos de SLA</h3>
     {ticket.sla?<div className="text-body-ui space-y-2">
       {ticket.sla_review?(['first_response','update','resolution'] as const).map(key=>{
         const item=ticket.sla_review![key];
         return <div key={key} className="space-y-1"><p className="font-medium">{key==='first_response'?'Primeira resposta':key==='update'?'Primeira atualização':'Resolução'}: {time(item.due_at)}</p><p>{slaState[item.state]}{item.evidence_at?' · Registro: '+time(item.evidence_at):''}</p></div>;
       }):<p>Consulta de acompanhamento indisponível. Prazos originais: {time(ticket.sla.first_response_at)} · {time(ticket.sla.update_at)} · {time(ticket.sla.resolution_at)}</p>}
       {ticket.sla_review&&<p className="text-metadata-ui text-muted-foreground">Consulta em {time(ticket.sla_review.checked_at)}.</p>}
     </div>:<p className="text-body-ui text-muted-foreground">Nenhum prazo de SLA configurado para este chamado.</p>}
     <p className="text-metadata-ui text-muted-foreground">Indicadores operacionais: dois primeiros comentários públicos registrados e primeira transição para resolvido; não comprovam entrega ao cliente nem cumprimento contratual. Pausas, esperas e reaberturas exigem revisão manual. Escalonamentos internos dependem do executor operacional configurado. Não há envio externo.</p>
   </section>
   <section aria-label="Escalonamentos de SLA" className="space-y-3 border-t border-border pt-3">
     <h3 className="text-section-title font-semibold">Escalonamentos de SLA</h3>
     <p className="text-body-ui text-muted-foreground">Fila gerencial interna. Registrar ciência não encerra o chamado nem certifica o SLA.</p>
     {!ticket.escalations.length&&<p className="text-body-ui text-muted-foreground">Nenhum escalonamento registrado.</p>}
     {ticket.escalations.map(e=><article key={e.id} className="space-y-1 border-b border-border pb-3 text-body-ui">
       <p className="font-medium">{milestoneLabels[e.milestone]} · {e.acknowledged_at?'Ciência registrada':'Aguardando ciência'}</p>
       <p>Prazo original: {time(e.due_at)} · Registro: {time(e.created_at)}</p>
       <p>Encaminhado para: {e.recipient}</p>
       {e.acknowledged_at?<p>Ciência: {e.acknowledger} · {time(e.acknowledged_at)}</p>:
        ticket.can_manage_assignment&&<Button variant="outline" disabled={disabled} onClick={()=>execute(()=>acknowledgeServiceDeskEscalation(ticket.id,e.id),'Ciência do escalonamento confirmada.')}>Registrar ciência — {milestoneLabels[e.milestone]}</Button>}
     </article>)}
   </section>
   <section className="space-y-2 border-t border-border pt-3" aria-label="Atendimento">
     <h3 className="text-section-title font-semibold">Atendimento</h3>
     {canChoose&&<div className="flex flex-wrap gap-2 items-end">
       <label className="text-body-ui flex-1">Responsável pelo chamado<ThemeSelect className="mt-1" value={assignee} disabled={disabled} onChange={e=>setAssignee(e.target.value)}>
         <option value="">Não atribuído</option>
         {ticket.assignee_id&&!assignees.some(a=>a.id===ticket.assignee_id)&&<option value={ticket.assignee_id} disabled>{ticket.assignee||'Responsável histórico'}</option>}
         {assignees.map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
       </ThemeSelect></label>
       <Button disabled={disabled||assignee===(ticket.assignee_id||'')} onClick={()=>execute(()=>assignServiceDeskTicket({id:ticket.id,expected:ticket.assignee_id,assignee:assignee||null}),'Responsável atualizado.')}>Salvar responsável</Button>
     </div>}
     <div className="flex flex-wrap items-end gap-2"><label className="text-body-ui flex-1">Nova situação
       <ThemeSelect className="mt-1" value={next} disabled={disabled} onChange={e=>setNext(e.target.value)}><option value="">Selecione</option>{(transitions[ticket.status]||[]).map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</ThemeSelect></label>
       <Button disabled={disabled||!next} onClick={()=>execute(()=>transitionServiceDeskTicket({id:ticket.id,expected:ticket.status,next}),'Situação atualizada.')}>Alterar situação</Button></div>
   </section>
   <section aria-label="Comentários registrados" className="border-t border-border pt-3 space-y-3"><h3 className="text-section-title font-semibold">Comentários</h3>
     {!ticket.comments.length&&<p className="text-body-ui text-muted-foreground">Nenhum comentário registrado.</p>}
     {ticket.comments.map(c=><article key={c.id} className="border-b border-border pb-2 text-body-ui"><p className="font-medium">{c.author} · {time(c.created_at)}</p><p className="whitespace-pre-wrap break-words">{c.body}</p><p className="text-metadata-ui text-muted-foreground">{c.visibility==='internal'?'Interno':'Compartilhável na organização'}</p></article>)}
     <label className="text-body-ui block">Tipo de registro<ThemeSelect className="mt-1" value={visibility} disabled={disabled} onChange={e=>setVisibility(e.target.value==='public'?'public':'internal')}>
       <option value="internal">Nota interna</option><option value="public">Comunicação com cliente (registro)</option>
     </ThemeSelect></label>
     {visibility==='public'&&<p className="text-metadata-ui text-muted-foreground">Registre uma comunicação que ocorreu. O CRM não enviará mensagem ao cliente.</p>}
     <label className="text-body-ui block">{visibility==='internal'?'Comentário interno':'Registro de comunicação'}<Textarea className="mt-1" value={comment} disabled={disabled} maxLength={5000} onChange={e=>setComment(e.target.value)}/></label>
     <Button variant="outline" disabled={disabled||!comment.trim()} onClick={()=>execute(()=>addServiceDeskComment({ticketId:ticket.id,body:comment,visibility}),visibility==='internal'?'Comentário interno registrado.':'Comunicação registrada.',()=>{setComment('');setVisibility('internal');})}>Registrar comentário</Button>
   </section>
   <section aria-label="Tempo registrado" className="border-t border-border pt-3 space-y-3"><h3 className="text-section-title font-semibold">Tempo trabalhado</h3><p className="text-body-ui font-medium">Total: {ticket.total_minutes} minutos</p>
     {ticket.time_entries.map(t=><article key={t.id} className="border-b border-border pb-2 text-body-ui"><p className="font-medium">{t.minutes} min · {t.author} · {time(t.created_at)}</p><p className="whitespace-pre-wrap break-words">{t.description}</p></article>)}
     <label className="text-body-ui block">Minutos trabalhados<Input type="number" className="mt-1" min={1} max={1440} step={1} value={minutes} disabled={disabled} onChange={e=>setMinutes(e.target.value)}/></label>
     <label className="text-body-ui block">Descrição do trabalho<Textarea className="mt-1" value={work} maxLength={5000} disabled={disabled} onChange={e=>setWork(e.target.value)}/></label>
     <Button variant="outline" disabled={disabled||!Number.isInteger(Number(minutes))||Number(minutes)<1||Number(minutes)>1440||!work.trim()}
       onClick={()=>execute(()=>recordServiceDeskTime({ticketId:ticket.id,minutes:Number(minutes),description:work}),'Tempo registrado.',()=>{setMinutes('');setWork('');})}>Registrar tempo</Button>
   </section>
   <section aria-label="Artigos vinculados" className="border-t border-border pt-3 space-y-3"><h3 className="text-section-title font-semibold">Base de conhecimento</h3>
     {ticket.knowledge.filter(a=>a.linked).map(a=><p key={a.id} className="text-body-ui break-words">{a.title} · revisão atual {a.revision} · {a.status}</p>)}
     {!ticket.knowledge.some(a=>a.linked)&&<p className="text-body-ui text-muted-foreground">Nenhum artigo acessível vinculado.</p>}
     <label className="text-body-ui block">Artigo publicado<ThemeSelect className="mt-1" value={article} disabled={disabled} onChange={e=>setArticle(e.target.value)}>
       <option value="">Selecione</option>{ticket.knowledge.filter(a=>!a.linked&&a.status==='published').map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</ThemeSelect></label>
     <Button variant="outline" disabled={disabled||!article} onClick={()=>execute(()=>linkServiceDeskKnowledge({ticketId:ticket.id,articleId:article}),'Artigo vinculado.')}>Vincular artigo</Button>
   </section>
   <section aria-label="Anexos privados" className="border-t border-border pt-3 space-y-3"><h3 className="text-section-title font-semibold">Anexos privados</h3>
     {!ticket.attachments.length&&<p className="text-body-ui text-muted-foreground">Nenhum anexo registrado.</p>}
     {ticket.attachments.map(a=><Button key={a.id} variant="outline" onClick={()=>download(a.id)}>{a.filename}</Button>)}
     <label className="text-body-ui block">Arquivo (PDF, PNG, JPEG ou TXT, até 5 MB)<input key={fileKey} type="file" disabled={disabled} accept=".pdf,.png,.jpg,.jpeg,.txt" onChange={e=>setFile(e.target.files?.[0]||null)} className="mt-1 w-full rounded-[var(--radius-control)] border border-input bg-surface-raised p-2 text-body-ui"/></label>
     <Button variant="outline" disabled={disabled||!file||file.size<1||file.size>5*1024*1024} onClick={upload}>Enviar anexo</Button>
   </section>
   <section aria-label="Histórico de eventos" className="border-t border-border pt-3 space-y-2"><h3 className="text-section-title font-semibold">Histórico de eventos</h3>
     {ticket.events.map(e=><p key={e.id} className="text-body-ui border-b border-border pb-2">{eventNames[e.event_type]||e.event_type} · {e.author} · {time(e.occurred_at)}{e.from_status&&e.to_status?' · '+statusLabel(e.from_status)+' → '+statusLabel(e.to_status):''}</p>)}
   </section>
  </CardContent></Card>;
}
