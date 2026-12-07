'use client';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import {createServiceDeskKnowledge,transitionServiceDeskKnowledge,
  updateServiceDeskKnowledge,type KnowledgeStatus,type KnowledgeVisibility} from '@/api-clients/service-desk';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { WorkspaceFrame, WorkspaceGrid, WorkspacePanel, WorkspacePanelHeader } from '@/components/layout/WorkspaceComposition';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import { BookOpen } from 'lucide-react';

type Article={id:string;title:string;content:string;revision:number;
  status:KnowledgeStatus;visibility:KnowledgeVisibility;author_user_id:string;updated_at:string};
const flow:Record<KnowledgeStatus,KnowledgeStatus[]>={
 draft:['in_review','archived'],in_review:['draft','published','archived'],
 published:['in_review','archived'],archived:['draft']
};
export function KnowledgeClient({initialArticles}:{initialArticles:Article[]}) {
 const router=useRouter();
 const [title,setTitle]=useState('');
 const [content,setContent]=useState('');
 const [visibility,setVisibility]=useState<KnowledgeVisibility>('tenant');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [editing,setEditing]=useState<Article|null>(null);
 async function create(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setMessage('');
  try{
    if(editing) await updateServiceDeskKnowledge({id:editing.id,
      expectedRevision:editing.revision,title,content,visibility});
    else await createServiceDeskKnowledge({title,content,visibility});
    setTitle('');setContent('');setEditing(null);
    setMessage('Revisão salva.');router.refresh();
  }catch{setMessage('Alteração recusada: revisão, organização ou permissão inválida.');}
  finally{setBusy(false);}
 }
 async function move(a:Article,next:KnowledgeStatus){
  setBusy(true);setMessage('');
  try{
    await transitionServiceDeskKnowledge({id:a.id,expectedRevision:a.revision,next});
    router.refresh();setMessage('Estado atualizado.');
  }catch{setMessage('Transição recusada; atualize a página.');}
  finally{setBusy(false);}
 }
 return <WorkspaceFrame>
  <PageHeader title="Base de conhecimento" description="Artigos vinculados à organização e à autenticação existentes no CRM." />
  {message&&<p role="status" className="rounded-[var(--radius-control)] border border-border bg-muted px-3 py-2 text-body-ui text-muted-foreground">{message}</p>}
  <WorkspaceGrid><WorkspacePanel span="half" className="min-w-0"><WorkspacePanelHeader title={editing?'Editar revisão':'Novo rascunho'}/><form onSubmit={create} className="grid gap-[var(--ds-workspace-gap)]">
    <label className="text-body-ui font-medium">Título<Input className="mt-1" required minLength={3}
      maxLength={240} value={title} onChange={e=>setTitle(e.target.value)}/></label>
    <label className="text-body-ui font-medium">Conteúdo<Textarea className="mt-1" required
      maxLength={100000} rows={5} value={content} onChange={e=>setContent(e.target.value)}/></label>
    <label className="text-body-ui font-medium">Visibilidade
      <ThemeSelect className="mt-1" value={visibility}
        onChange={e=>setVisibility(e.target.value as KnowledgeVisibility)}>
        <option value="tenant">Organização</option>
        <option value="private">Privado</option>
        <option value="public">Público interno da organização</option>
      </ThemeSelect>
    </label>
    <div className="flex gap-2"><Button disabled={busy} type="submit">Salvar</Button>
      {editing&&<Button type="button" variant="outline" onClick={()=>{setEditing(null);setTitle('');setContent('');}}>Cancelar</Button>}</div>
  </form></WorkspacePanel>
  <section className="min-w-0 space-y-3" data-workspace-span="half" aria-label="Artigos">
   <WorkspacePanelHeader title="Artigos" />
   {initialArticles.length===0?<PremiumEmptyState icon={BookOpen} title="Nenhum artigo" description="Crie um rascunho para iniciar a base de conhecimento."/>:
   initialArticles.map(a=><WorkspacePanel key={a.id} role="article">
    <h2 className="ds-type-record break-words">{a.title}</h2>
    <p className="text-body-ui">Estado: {a.status} · Revisão: {a.revision} · {a.visibility}</p>
    <p className="ds-type-body whitespace-pre-wrap break-words">{a.content}</p>
    <div className="mt-3 flex justify-end">
      <RowActionsMenu label={`Ações do artigo ${a.title}`} disabled={busy} actions={[
        ['draft','in_review'].includes(a.status) && {label:'Editar',onAction:()=>{setEditing(a);setTitle(a.title);setContent(a.content);setVisibility(a.visibility);}},
        ...flow[a.status].map(next=>({label:`Mover para ${next}`,onAction:()=>void move(a,next)}))
      ]} />
    </div>
   </WorkspacePanel>)}
  </section></WorkspaceGrid>
 </WorkspaceFrame>;
}
