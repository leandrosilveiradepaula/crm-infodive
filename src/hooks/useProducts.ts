import { useState, useEffect } from 'react';
import { getProducts } from '@/app/(dashboard)/products/actions';
import type { Product } from '@/types/product';
import { useAuth } from './useAuth';

type CatalogState={scope:string;products:Product[];error:string|null};

/** Do not keep tenant records in an unkeyed module-level cache. An old
 * response must never become visible after a user or organization changes. */
export function useProducts() {
    const {user,profile,loading:authLoading}=useAuth();
    const organizationId=profile?.organization_id;
    const scope=!authLoading&&user?.id&&profile?.id===user.id&&organizationId?user.id+':'+organizationId:null;
    const [result,setResult]=useState<CatalogState|null>(null);
    const [attempt,setAttempt]=useState(0);
    useEffect(()=>{
        let live=true;
        setResult(null);
        if(!scope)return;
        getProducts().then(products=>{
            if(!Array.isArray(products)||products.some(p=>p.organization_id!==organizationId))throw Error('CATALOG_SCOPE');
            if(live)setResult({scope,products,error:null});
        }).catch(()=>{
            if(live)setResult({scope,products:[],error:'Não foi possível confirmar o catálogo.'});
        });
        return ()=>{live=false;};
    },[scope,organizationId,attempt]);
    const current=scope&&result?.scope===scope?result:null;
    return {products:current?.products??[],loading:authLoading||Boolean(scope&&!current),
        error:current?.error??(!authLoading&&!scope?'Sessão comercial indisponível.':null),retry:()=>{setResult(null);setAttempt(a=>a+1);}};
}
