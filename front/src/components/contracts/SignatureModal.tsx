'use client';

import { useState } from 'react';
import type { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface SignatureModalProps {
    contract: Contract;
    onClose:()=>void;
    onAccept:(confirmed:boolean)=>Promise<void>;
}
export function SignatureModal({contract,onClose,onAccept}:SignatureModalProps) {
    const [confirmed,setConfirmed]=useState(false);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    async function save(){
        if(!confirmed||busy)return;
        setBusy(true);setError('');
        try{await onAccept(true);}
        catch(err){setError(err instanceof Error?err.message:'Não foi possível registrar o aceite.');}
        finally{setBusy(false);}
    }
    return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
        <DialogContent className="max-w-lg" showCloseButton={!busy}>
            <DialogHeader>
                <DialogTitle>Registrar aceite interno</DialogTitle>
                <DialogDescription>{contract.title}</DialogDescription>
            </DialogHeader>
            <p className="text-body-ui">O CRM registra o usuário autenticado, a data e a integridade do texto salvo. Este aceite não representa a assinatura do cliente nem um certificado digital qualificado.</p>
            <label className="flex items-start gap-3 text-body-ui">
                <input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={busy}/>
                Confirmo, em meu próprio nome, o aceite interno desta versão do contrato.
            </label>
            {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
            <DialogFooter>
                <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
                <Button disabled={busy||!confirmed} onClick={save}>{busy?'Registrando...':'Confirmar aceite interno'}</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>;
}
