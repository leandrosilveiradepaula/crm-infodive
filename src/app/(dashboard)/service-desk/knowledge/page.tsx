import { WorkspaceFrame } from '@/components/layout/WorkspaceComposition';
import { PageHeader } from '@/components/layout/PageHeader';
import { UnavailableWorkspaceState } from '@/components/layout/UnavailableWorkspaceState';
import { listServiceDeskKnowledge } from '../actions';
import { KnowledgeClient } from './knowledge-client';
export const dynamic='force-dynamic';
export default async function KnowledgePage(){
  try{return <KnowledgeClient initialArticles={await listServiceDeskKnowledge()}/>;}
  catch{return <WorkspaceFrame>
    <PageHeader title="Base de conhecimento" />
    <UnavailableWorkspaceState description="Não autorizado ou conhecimento indisponível." />
  </WorkspaceFrame>;}
}
