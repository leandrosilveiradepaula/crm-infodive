'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { usePermissions } from '@/hooks/usePermissions';
import { useAuth } from '@/hooks/useAuth';
import { getSupplierCostReferences } from '@/app/(dashboard)/settings/price-lists-actions';
import type { SupplierCostReference } from '@/lib/supplier-cost-references';

type State = {scope:string;productId:string;status:'loading'|'error'|'ready';data:SupplierCostReference[];matched:number;scanned:number;total:number};
export function SupplierCostReferences({productId}:{productId:string}) {
    const {user,profile,loading}=useAuth();
    const {can}=usePermissions();
    const scope=!loading&&user?.id&&profile?.id===user.id&&profile.organization_id&&can('products:edit')?user.id+':'+profile.organization_id:null;
    const [expanded,setExpanded]=useState(false);
    const [attempt,setAttempt]=useState(0);
    const [state,setState]=useState<State|null>(null);
    useEffect(()=>{
        if(!scope||!expanded)return;
        let live=true;
        setState({scope,productId,status:'loading',data:[],matched:0,scanned:0,total:0});
        getSupplierCostReferences(productId).then(result=>{
            if(!live)return;
            if(!result.success){setState({scope,productId,status:'error',data:[],matched:0,scanned:0,total:0});return;}
            setState({scope,productId,status:'ready',data:result.data,matched:result.matched,scanned:result.scanned,total:result.total});
        }).catch(()=>{if(live)setState({scope,productId,status:'error',data:[],matched:0,scanned:0,total:0});});
        return ()=>{live=false;};
    },[scope,expanded,productId,attempt]);
    if(!scope)return null;
    const current=state?.scope===scope&&state.productId===productId?state:null;
    return <section aria-label="Referências de custo do fornecedor" className="surface-panel min-w-0 space-y-3 p-[var(--ds-card-padding-inline)]" data-slot="supplier-cost-references">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="ds-type-section-title">Referências de custo do fornecedor</h3>
            <Button type="button" size="sm" variant="outline" aria-expanded={expanded} onClick={()=>{if(!expanded)setState(null);setExpanded(!expanded);}}>{expanded?'Ocultar referências':'Consultar referências'}</Button>
        </div>
        <p className="ds-type-body text-muted-foreground">Consulta histórica. Não altera custo, preço, margem ou câmbio da oportunidade.</p>
        {expanded&&(!current||current.status==='loading'?<p role="status" className="ds-type-body">Consultando referências...</p>:current.status==='error'?<div className="space-y-2"><p role="alert" className="ds-type-body">Não foi possível consultar as referências.</p><Button type="button" variant="outline" size="sm" onClick={()=>setAttempt(n=>n+1)}>Tentar novamente</Button></div>:<>
            <p className="ds-type-metadata text-muted-foreground">Consultadas {current.scanned} de {current.total} importações com custos. {current.matched} referências encontradas para este produto; exibindo {current.data.length}.</p>
            {current.data.length===0?<p className="ds-type-body">Nenhuma referência de custo nas importações consultadas. O produto continua disponível no catálogo.</p>:<ul role="list" className="divide-y divide-border">
                {current.data.map(ref=><li key={ref.batchId} className="grid min-w-0 gap-2 py-3 sm:grid-cols-2">
                    <div className="min-w-0"><p className="ds-type-emphasis text-foreground [overflow-wrap:anywhere]">{ref.listName}</p><p className="ds-type-body text-muted-foreground [overflow-wrap:anywhere]">{ref.manufacturer} · {new Date(ref.uploadedAt).toLocaleDateString('pt-BR')}</p></div>
                    <p className="ds-type-emphasis text-foreground">{ref.currency} {ref.amount}</p>
                </li>)}
            </ul>}
        </>)}
    </section>;
}
