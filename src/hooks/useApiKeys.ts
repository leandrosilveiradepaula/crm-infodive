import {useState,useEffect,useCallback} from 'react';
import {getApiKeys,revokeApiKey} from '@/app/(dashboard)/integrations/apikey-actions';
import type {ApiKey} from '@/types/integration';
export function useApiKeys(initial:ApiKey[]){
    const [keys,setKeys]=useState(initial);
    const [loading,setLoading]=useState(false);
    const [error,setError]=useState('');
    useEffect(()=>setKeys(initial),[initial]);
    const refetch=useCallback(async()=>{
        setLoading(true);setError('');
        try{setKeys(await getApiKeys());}
        catch(err){setError(err instanceof Error?err.message:'Consulta indisponível.');}
        finally{setLoading(false);}
    },[]);
    async function revokeKey(id:string){
        const receipt=await revokeApiKey(id);
        if(receipt.success!==true||receipt.id!==id||receipt.status!=='revoked')throw Error('Revogação do registro não confirmada.');
        setKeys(prev=>prev.map(row=>row.id===id?{...row,status:'revoked'}:row));
    }
    return {keys,loading,error,revokeKey,refetch};
}
