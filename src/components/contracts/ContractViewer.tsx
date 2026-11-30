'use client';

import { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import type { Contract } from '@/types/contract';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

export function contractStatusLabel(contract:Contract) {
    if(contract.status==='signed') return contract.acceptance?.matchesDocument ? 'Aceite interno registrado' : 'Assinado (histórico)';
    return {draft:'Rascunho',sent:'Enviado',viewed:'Visualizado',declined:'Declinado'}[contract.status];
}

interface ContractViewerProps {
    contract: Contract;
    onClose: () => void;
    onEdit: () => void;
    onAccept: () => void;
    onDelete: () => Promise<void>;
}
export function ContractViewer({contract,onClose,onEdit,onAccept,onDelete}:ContractViewerProps) {
    const [confirmDelete,setConfirmDelete]=useState(false);
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');
    const body=contract.content_json?.text;
    const acceptance=contract.acceptance;
    async function remove(){
        if(busy)return;
        setBusy(true);setError('');
        try{await onDelete();}
        catch(err){setError(err instanceof Error?err.message:'Não foi possível excluir o rascunho.');}
        finally{setBusy(false);}
    }
    return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto" showCloseButton={!busy}>
            <DialogHeader>
                <DialogTitle>{contract.title}</DialogTitle>
                <DialogDescription>{contract.company} · {contractStatusLabel(contract)}</DialogDescription>
            </DialogHeader>
            <p className="text-section-title font-semibold">{new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(contract.value)}</p>
            {body?.trim() ? <article aria-label="Texto salvo do contrato" className="surface-panel p-5 whitespace-pre-wrap break-words text-body-ui">{body}</article>
                : <div className="surface-panel p-5 text-muted-foreground text-body-ui flex items-center gap-2"><FileText/> Este contrato não possui texto salvo.</div>}
            {acceptance && <section aria-label="Comprovante de aceite interno" className="surface-panel p-4 space-y-2 text-body-ui">
                <p className="font-semibold">{acceptance.matchesDocument ? 'Aceite interno registrado' : 'Comprovante não corresponde à versão atual — revise o histórico.'}</p>
                <p>Registrado por: {acceptance.actorName}</p>
                <p>Data: {new Date(acceptance.acceptedAt).toLocaleString('pt-BR')}</p>
                <p className="break-all text-metadata-ui">Hash do documento: {acceptance.documentHash}</p>
                <p className="text-muted-foreground">Registro de aceite interno no CRM; não comprova assinatura de terceiro nem é certificado digital qualificado.</p>
            </section>}
            {contract.status==='signed'&&!acceptance&&<p role="status" className="text-body-ui text-muted-foreground">Registro histórico sem comprovante de aceite interno. Nenhuma assinatura será simulada.</p>}
            {error&&<p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
            {confirmDelete&&<div className="surface-panel p-3 space-y-2">
                <p className="text-body-ui">Confirma a exclusão deste rascunho? Contratos com histórico ou vínculos protegidos não podem ser excluídos.</p>
                <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy} onClick={()=>setConfirmDelete(false)}>Cancelar exclusão</Button>
                <Button variant="destructive" disabled={busy} onClick={remove}>Confirmar exclusão</Button></div>
            </div>}
            <DialogFooter className="flex-wrap">
                <Button variant="outline" disabled={busy} onClick={onClose}>Fechar</Button>
                {body?.trim()&&(!acceptance||acceptance.matchesDocument)&&<Button variant="outline" asChild>
                    <a href={'/api/contracts/'+contract.id+'/pdf'}><Download/> Baixar PDF</a>
                </Button>}
                {contract.status==='draft'&&<><Button variant="outline" disabled={busy} onClick={()=>setConfirmDelete(true)}>Excluir rascunho</Button>
                    <Button variant="outline" disabled={busy} onClick={onEdit}>Editar rascunho</Button></>}
                {['draft','sent','viewed'].includes(contract.status)&&!!body?.trim()&&!acceptance&&<Button disabled={busy} onClick={onAccept}>Registrar aceite interno</Button>}
            </DialogFooter>
        </DialogContent>
    </Dialog>;
}
