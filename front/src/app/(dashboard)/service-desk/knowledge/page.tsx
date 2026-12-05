import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { listServiceDeskKnowledge } from '@crm/back/api/service-desk';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { KnowledgeClient } from './knowledge-client';
export const dynamic='force-dynamic';
export default async function KnowledgePage(){
  try{return <KnowledgeClient initialArticles={await runWithNextContext(()=>listServiceDeskKnowledge())}/>;}
  catch{return <div className="space-y-6 pb-10">
    <PageHeader title="Base de conhecimento" />
    <UnavailableWorkspaceState description="Não autorizado ou conhecimento indisponível." />
  </div>;}
}
