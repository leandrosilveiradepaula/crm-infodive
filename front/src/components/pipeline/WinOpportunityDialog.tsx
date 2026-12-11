'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CLOSING_EVIDENCE_CATEGORIES, type BillingType, type ClosingEvidenceCategory, type OpportunityRecord } from '@crm/back/contracts/opportunity';
import type { ProposalSummary } from '@crm/back/contracts/proposal-document';
import type { OpportunityItemRecord } from '@crm/back/contracts/opportunity-item';
import { listOpportunityItems, uploadClosingEvidence, winOpportunity } from '@/api-clients/opportunities';
import { listProposals } from '@/api-clients/proposals';
import { FormDialogContent, FormDialogFields, FormDialogFooter, FormDialogForm, FormDialogHeader } from '@/components/layout/FormDialogComposition';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { ThemeInput, ThemeLabel, ThemeSelect } from '@/components/ui/theme/ThemeComponents';

interface WinOpportunityDialogProps {
    deal: OpportunityRecord;
    onClose: () => void;
    /** Called after every attempt, so the funil shows what the server has. */
    onSettled: () => void;
}

export function WinOpportunityDialog({ deal, onClose, onSettled }: WinOpportunityDialogProps) {
    const id = useId();
    const [billingType, setBillingType] = useState<BillingType | ''>('');
    const [category, setCategory] = useState<ClosingEvidenceCategory>('ordem_compra');
    const [file, setFile] = useState<File | null>(null);
    const [signed, setSigned] = useState<ProposalSummary[]>([]);
    /** The signed Proposal used as evidence; empty means a file. */
    const [proposalId, setProposalId] = useState('');
    /** Top-level optional Items: the Seller marks the ones the customer bought. */
    const [optionalItems, setOptionalItems] = useState<OpportunityItemRecord[]>([]);
    const [purchased, setPurchased] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const uploaded = useRef<{ file: File; category: ClosingEvidenceCategory; id: string } | null>(null);
    const attempt = useRef<{ payload: string; key: string } | null>(null);

    useEffect(() => {
        let active = true;
        listProposals(deal.id)
            .then(proposals => {
                if (active) setSigned(proposals.filter(proposal => proposal.status === 'signed' && proposal.signed_source === 'public_link'));
            })
            .catch(() => { if (active) setError('Não foi possível buscar as Propostas assinadas. Anexe um arquivo ou tente novamente.'); });
        return () => { active = false; };
    }, [deal.id]);

    useEffect(() => {
        let active = true;
        listOpportunityItems(deal.id)
            .then(snapshot => {
                if (active) setOptionalItems(snapshot.items.filter(item => item.is_optional && !item.parent_id));
            })
            .catch(() => { if (active) setError('Não foi possível buscar os Itens opcionais. Feche e tente novamente.'); });
        return () => { active = false; };
    }, [deal.id]);

    const evidenceId = async () => {
        if (!file) return undefined;
        if (uploaded.current?.file !== file || uploaded.current.category !== category) {
            uploaded.current = { file, category, id: (await uploadClosingEvidence(deal.id, file, category)).id };
        }
        return uploaded.current.id;
    };
    const confirm = async () => {
        if (!billingType) return;
        setBusy(true); setError('');
        try {
            const evidence = proposalId ? { evidence_proposal_id: proposalId } : { evidence_file_id: await evidenceId() };
            const input = { revision: deal.revision, billing_type: billingType, purchased_optional_item_ids: purchased, ...evidence };
            const payload = JSON.stringify(input);
            // A retry of the same request keeps its key, so the server never applies it twice.
            if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };
            await winOpportunity(deal.id, input, attempt.current.key);
            toast.success('Oportunidade ganha! Os Pedidos foram gerados.');
            onClose();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Não foi possível registrar o ganho.');
        } finally {
            setBusy(false);
            onSettled();
        }
    };

    return (
        <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
            <FormDialogContent>
                <FormDialogHeader title="Ganhar Oportunidade"
                    description={`${deal.title}: gera um Pedido por Distribuidor. Uma Oportunidade ganha não volta ao funil.`} />
                <FormDialogForm onSubmit={event => { event.preventDefault(); void confirm(); }}>
                    <FormDialogFields>
                        <div>
                            <ThemeLabel htmlFor={id + '-billing'}>Tipo de faturamento</ThemeLabel>
                            <ThemeSelect id={id + '-billing'} required disabled={busy} value={billingType}
                                onChange={event => setBillingType(event.target.value as BillingType | '')}>
                                <option value="">Selecione</option>
                                <option value="direct">Direto pela Infodive</option>
                                <option value="indirect">Pelo Distribuidor</option>
                            </ThemeSelect>
                        </div>
                        <div>
                            <ThemeLabel htmlFor={id + '-category'}>Tipo de evidência</ThemeLabel>
                            <ThemeSelect id={id + '-category'} disabled={busy} value={proposalId || category}
                                onChange={event => {
                                    const value = event.target.value;
                                    const chosen = signed.find(proposal => proposal.id === value);
                                    setProposalId(chosen?.id ?? '');
                                    if (!chosen) setCategory(value as ClosingEvidenceCategory);
                                }}>
                                {signed.map(proposal => <option key={proposal.id} value={proposal.id}>Proposta assinada pelo link ({proposal.number})</option>)}
                                {CLOSING_EVIDENCE_CATEGORIES.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
                            </ThemeSelect>
                        </div>
                        {!proposalId && (
                            <div>
                                <ThemeLabel htmlFor={id + '-file'}>Arquivo da evidência</ThemeLabel>
                                <ThemeInput id={id + '-file'} type="file" disabled={busy}
                                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.csv,.txt"
                                    onChange={event => setFile(event.target.files?.[0] ?? null)} />
                            </div>
                        )}
                        {optionalItems.length > 0 && (
                            <fieldset disabled={busy}>
                                <legend className="ds-type-body">Itens opcionais comprados</legend>
                                {optionalItems.map(item => (
                                    <label key={item.id} className="flex items-center gap-2">
                                        <input type="checkbox" checked={purchased.includes(item.id)}
                                            onChange={event => setPurchased(current => event.target.checked
                                                ? [...current, item.id] : current.filter(value => value !== item.id))} />
                                        <span>{item.name}</span>
                                    </label>
                                ))}
                            </fieldset>
                        )}
                        {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
                    </FormDialogFields>
                    <FormDialogFooter>
                        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
                        <Button type="submit" disabled={busy}>{busy ? 'Registrando...' : 'Confirmar ganho'}</Button>
                    </FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog>
    );
}
