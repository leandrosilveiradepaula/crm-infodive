import {useState,useEffect,useCallback} from 'react';
import {getWebhooks,createWebhook,pauseWebhook,deleteWebhook as removeWebhook} from '@/app/(dashboard)/integrations/actions';
import type {Webhook,WebhookDraftInput} from '@/types/integration';
export type {Webhook} from '@/types/integration';
export function useWebhooks(initial:Webhook[]){
    const [webhooks,setWebhooks]=useState(initial);
    const [loading,setLoading]=useState(false);
    const [error,setError]=useState('');
    useEffect(()=>setWebhooks(initial),[initial]);
    const refetch=useCallback(async()=>{
        setLoading(true);setError('');
        try{setWebhooks(await getWebhooks());}
        catch(err){setError(err instanceof Error?err.message:'Consulta indisponível.');}
        finally{setLoading(false);}
    },[]);
    async function addWebhook(input:WebhookDraftInput){
        const receipt=await createWebhook(input);
        if(receipt.success!==true||receipt.status!=='inactive')throw Error('Rascunho não confirmado.');
        await refetch();
    }
    async function pause(id:string){
        const receipt=await pauseWebhook(id);
        if(receipt.success!==true||receipt.id!==id||receipt.status!=='inactive')throw Error('Pausa do registro não confirmada.');
        await refetch();
    }
    async function deleteWebhook(id:string){
        const receipt=await removeWebhook(id);
        if(receipt.success!==true||receipt.id!==id||receipt.status!=='deleted')throw Error('Exclusão não confirmada.');
        setWebhooks(prev=>prev.filter(row=>row.id!==id));
    }
    return {webhooks,loading,error,addWebhook,pause,deleteWebhook,refetch};
}
