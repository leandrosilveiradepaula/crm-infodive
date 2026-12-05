'use client';
import {useState} from 'react';
import {useApiKeys} from '@/hooks/useApiKeys';
import {Button} from '@/components/ui/button';
import type {ApiKey} from '@/types/integration';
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
        <div className="rounded-[var(--radius-panel)] border border-border bg-card p-5 space-y-2">
            <h3 className="font-semibold text-section-title">Registros de API</h3>
            <p className="text-body-ui text-muted-foreground">Emissão de chaves indisponível: não há endpoint de API habilitado para estes registros. Prefixos legados não comprovam uma credencial válida.</p>
            <Button variant="outline" size="sm" disabled={loading||!!pending} onClick={refetch}>Atualizar registros</Button>
        </div>
        {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
        {feedback&&<p role="status" className="text-body-ui">{feedback}</p>}
        {!keys.length&&<p className="text-body-ui text-muted-foreground p-4">Nenhum registro legado encontrado.</p>}
        {keys.map(key=><article key={key.id} className="rounded-[var(--radius-panel)] border border-border bg-card p-4 space-y-2">
            <h4 className="font-semibold break-words">{key.name}</h4>
            <p className="text-body-ui text-muted-foreground">{key.status==='revoked'?'Registro revogado':'Registro legado — validade não verificada'}</p>
            {key.created_at&&<p className="text-metadata-ui text-muted-foreground">Criado em {new Date(key.created_at).toLocaleDateString('pt-BR')}</p>}
            {key.status==='active'&&<Button variant="outline" disabled={!!pending||loading} onClick={()=>revoke(key.id)}>Revogar registro</Button>}
        </article>)}
    </section>;
}
