'use client';
import {useState,useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {PageHeader} from '@/components/layout/PageHeader';
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs';
import {Button} from '@/components/ui/button';
import {IntegrationKeys} from '@/components/integrations/IntegrationKeys';
import {IntegrationWebhooks} from '@/components/integrations/IntegrationWebhooks';
import {toggleIntegrationStatus} from '@/api-clients/integrations';
import {ConnectEmailButton} from '@/components/settings/ConnectEmailButton';
import type {Integration,ApiKey,Webhook} from '@/types/integration';
interface Props {initialIntegrations:Integration[];initialKeys:ApiKey[];initialWebhooks:Webhook[];}
export default function IntegrationsClientPage({initialIntegrations,initialKeys,initialWebhooks}:Props){
    const router=useRouter();
    const [rows,setRows]=useState(initialIntegrations);
    const [pending,setPending]=useState<string|null>(null);
    const [feedback,setFeedback]=useState('');
    useEffect(()=>setRows(initialIntegrations),[initialIntegrations]);
    async function disconnect(row:Integration){
        if(pending||!row.status||!confirm('Marcar o registro como desconectado? Isso não revoga uma autorização externa.'))return;
        setPending(row.id);setFeedback('');
        try{
            const receipt=await toggleIntegrationStatus(row.id,row.status);
            if(receipt.success!==true||receipt.id!==row.id||receipt.status!=='disconnected')throw Error('Alteração não confirmada.');
            setRows(prev=>prev.map(item=>item.id===row.id?{...item,status:'disconnected'}:item));
            setFeedback('Registro marcado como desconectado.');router.refresh();
        }catch(err){setFeedback(err instanceof Error?err.message:'Alteração não confirmada.');}
        finally{setPending(null);}
    }
    return <div className="ds-workspace-stack">
        <PageHeader title="Integrações & API" description="Gerencie configurações e acompanhe a disponibilidade real das integrações."/>
        <Tabs defaultValue="apps" className="w-full">
            <TabsList layout="workspace" aria-label="Seções de integrações"><TabsTrigger value="apps">Integrações</TabsTrigger><TabsTrigger value="dev">API e Webhooks</TabsTrigger></TabsList>
            <TabsContent value="apps" className="space-y-4">
                <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5 space-y-3">
                    <h3 className="text-section-title font-semibold">Microsoft 365</h3>
                    <p className="text-body-ui text-muted-foreground">Conecte sua conta pessoal de trabalho pelo fluxo de autorização do Inbox. A autorização real precisa ser confirmada pela Microsoft.</p>
                    <ConnectEmailButton />
                    <Button variant="outline" onClick={()=>router.push('/inbox')}>Abrir Inbox</Button>
                </section>
                <h3 className="text-section-title font-semibold">Registros de outros provedores</h3>
                <p className="text-body-ui text-muted-foreground">Os registros abaixo não comprovam conexão operacional. O CRM não simula sincronizações, pedidos, mensagens ou notificações externas.</p>
                {feedback&&<p role="status" className="text-body-ui">{feedback}</p>}
                {!rows.length&&<p className="text-body-ui text-muted-foreground">Nenhum provedor adicional registrado.</p>}
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{rows.map(row=><article key={row.id} className="rounded-[var(--radius-panel)] border border-border bg-card p-5 space-y-2">
                    <h3 className="text-section-title font-semibold break-words">{row.name}</h3>
                    <p className="text-metadata-ui text-muted-foreground">{row.provider}</p>
                    <p className="text-body-ui">{row.status==='disconnected'?'Registro desconectado':'Registro histórico — conexão não verificada'}</p>
                    {row.lastSync&&<p className="text-metadata-ui text-muted-foreground">Última sincronização registrada: {new Date(row.lastSync).toLocaleString('pt-BR')} (não verificada)</p>}
                    {['connected','error'].includes(row.status??'')&&<Button variant="outline" disabled={!!pending} onClick={()=>disconnect(row)}>Marcar registro como desconectado</Button>}
                </article>)}</div>
            </TabsContent>
            <TabsContent value="dev" className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                <IntegrationKeys initialKeys={initialKeys}/><IntegrationWebhooks initialWebhooks={initialWebhooks}/>
            </TabsContent>
        </Tabs>
    </div>;
}
