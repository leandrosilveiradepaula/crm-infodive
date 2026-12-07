import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { listServiceDeskKnowledge } from '@crm/back/api/service-desk';
import { runWithNextContext } from '@/lib/next-request-adapter';
import { KnowledgeClient } from './knowledge-client';
export const dynamic='force-dynamic';
export default async function KnowledgePage(){
  let initialArticles: Awaited<ReturnType<typeof listServiceDeskKnowledge>> | null = null;
  try{initialArticles=await runWithNextContext(()=>listServiceDeskKnowledge());}
  catch{initialArticles=null;}
  if(!initialArticles){return <WorkspaceFrame>
    <PageHeader title="Base de conhecimento" />
    <UnavailableWorkspaceState description="Não autorizado ou conhecimento indisponível." />
  </WorkspaceFrame>;}
  return <KnowledgeClient initialArticles={initialArticles}/>;
}
