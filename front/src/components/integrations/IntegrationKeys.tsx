'use client';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import {useState} from 'react';
import {useApiKeys} from '@/hooks/useApiKeys';
import {Button} from '@/components/ui/button';
import {WorkspacePanel,WorkspacePanelHeader} from '@/components/layout/WorkspaceComposition';
import type {ApiKey} from '@crm/back/contracts/integration';
export function IntegrationKeys({initialKeys}:{initialKeys:ApiKey[]}){
    const {keys,loading,error,revokeKey,refetch}=useApiKeys(initialKeys);
    const [pending,setPending]=useState<string|null>(null);
    const [feedback,setFeedback]=useState('');
    async function revoke(id:string){
        if(pending||!confirm('Marcar este registro legado como revogado? Esta alteração não revoga credenciais em sistemas externos.'))return;
        setPending(id);setFeedback('');
        try{await revokeKey(id);setFeedback('Registro marcado como revogado.');}
        catch(err){setFeedback(err instanceof Error?err.message:'Alteração não confirmada.');}
        finally{setPending(null);}
    }
    return <section aria-label="Registros de API" className="space-y-4">
        <WorkspacePanel>
            <WorkspacePanelHeader title="Registros de API" description="Emissão de chaves indisponível: não há endpoint de API habilitado para estes registros. Prefixos legados não comprovam uma credencial válida." />
            <Button variant="outline" size="sm" disabled={loading||!!pending} onClick={refetch}>Atualizar registros</Button>
        </WorkspacePanel>
        {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
        {feedback&&<p role="status" className="text-body-ui">{feedback}</p>}
        {!keys.length&&<p className="text-body-ui text-muted-foreground p-4">Nenhum registro legado encontrado.</p>}
        {keys.map(key=><WorkspacePanel key={key.id} role="article" className="gap-[var(--ds-card-gap)]">
            <WorkspacePanelHeader title={key.name} as="h3" />
            <p className="text-body-ui text-muted-foreground">{key.status==='revoked'?'Registro revogado':'Registro legado — validade não verificada'}</p>
            {key.created_at&&<p className="text-metadata-ui text-muted-foreground">Criado em {new Date(key.created_at).toLocaleDateString('pt-BR')}</p>}
            <div className="flex justify-end"><RowActionsMenu label={`Ações do registro ${key.name}`} disabled={!!pending||loading} actions={[
                key.status==='active' && {label:'Revogar registro',destructive:true,onAction:()=>void revoke(key.id)}
            ]} /></div>
        </WorkspacePanel>)}
    </section>;
}
