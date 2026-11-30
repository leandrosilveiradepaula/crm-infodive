'use client';

import { useState, type FormEvent } from 'react';
import type { Deal } from '@/types/deal';
import type { Contract } from '@/types/contract';
import { createContract, updateContract } from '@/app/(dashboard)/contracts/actions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

interface ContractBuilderProps {
    deal?: Deal;
    contract?: Contract;
    onSaved: (contract: Contract) => void;
    onClose: () => void;
}

export function ContractBuilder({ deal, contract, onSaved, onClose }: ContractBuilderProps) {
    const linked=!!(deal?.id || contract?.dealId);
    const [title,setTitle]=useState(contract?.title ?? (deal ? 'Contrato - '+deal.company : ''));
    const [company,setCompany]=useState(contract?.company ?? deal?.company ?? '');
    const [amount,setAmount]=useState(String(contract?.value ?? deal?.value ?? 0));
    const [type,setType]=useState<Contract['type']>(contract?.type ?? 'service');
    const [content,setContent]=useState(contract?.content_json?.text ?? '');
    const [busy,setBusy]=useState(false);
    const [error,setError]=useState('');

    async function save(event:FormEvent) {
        event.preventDefault();
        if(busy) return;
        setBusy(true); setError('');
        try {
            const payload:Partial<Contract>={title:title.trim(),type,content_json:{text:content}};
            if(!linked) {
                const value=Number(amount);
                if(!company.trim() || !amount.trim() || !Number.isFinite(value) || value<0) throw new Error('Informe a empresa e um valor válido.');
                payload.company=company.trim(); payload.value=value;
            }
            if(deal && !contract) payload.dealId=deal.id;
            const result=contract
                ? await updateContract(contract.id,payload,contract.versionToken ?? '')
                : await createContract(payload);
            if(!result.success || !result.data) throw new Error(result.success ? 'Gravação não confirmada.' : result.error);
            onSaved(result.data);
        } catch(err) {setError(err instanceof Error ? err.message : 'Não foi possível salvar o contrato.');}
        finally {setBusy(false);}
    }
    return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto" showCloseButton={!busy}>
            <DialogHeader>
                <DialogTitle>{contract ? 'Editar rascunho' : 'Novo contrato'}</DialogTitle>
                <DialogDescription>Salve o texto real do documento. Nenhuma cláusula ou assinatura será preenchida automaticamente.</DialogDescription>
            </DialogHeader>
            <form onSubmit={save} className="space-y-4">
                {error && <p role="alert" className="text-body-ui text-destructive-readable">{error}</p>}
                <label className="block space-y-1">
                    <span className="text-label-ui font-medium">Título do contrato</span>
                    <Input required maxLength={500} value={title} onChange={e=>setTitle(e.target.value)} disabled={busy}/>
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                        <span className="text-label-ui font-medium">Empresa</span>
                        <Input required={!linked} maxLength={500} value={company} onChange={e=>setCompany(e.target.value)} disabled={busy || linked}/>
                    </label>
                    <label className="block space-y-1">
                        <span className="text-label-ui font-medium">Valor (R$)</span>
                        <Input type="number" min="0" step="0.01" required={!linked} value={amount} onChange={e=>setAmount(e.target.value)} disabled={busy || linked}/>
                    </label>
                </div>
                {linked && <p className="text-metadata-ui text-muted-foreground">Empresa e valor do contrato vinculado são preservados a partir da oportunidade.</p>}
                <label className="block space-y-1">
                    <span className="text-label-ui font-medium">Tipo de contrato</span>
                    <ThemeSelect value={type} onChange={e=>setType(e.target.value as Contract['type'])} disabled={busy}>
                        <option value="service">Serviços</option><option value="nda">Confidencialidade</option><option value="sales">Venda</option>
                    </ThemeSelect>
                </label>
                <label className="block space-y-1">
                    <span className="text-label-ui font-medium">Texto do contrato</span>
                    <Textarea rows={12} maxLength={100000} value={content} onChange={e=>setContent(e.target.value)} disabled={busy}
                        placeholder="Insira o texto revisado do contrato."/>
                </label>
                <DialogFooter>
                    <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
                    <Button type="submit" disabled={busy || !title.trim()}>{busy ? 'Salvando...' : 'Salvar rascunho'}</Button>
                </DialogFooter>
            </form>
        </DialogContent>
    </Dialog>;
}
