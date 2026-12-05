'use client';

import { useState, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { Deal } from '@/types/deal';
import type { Contact } from '@/types/contact';
import type { Proposal } from '@/types/proposal';
import {
    updateDeal,
    updateDealStage,
    getAccounts,
    getAccountContacts,
    deleteProposal,
    updateProposal,
} from '@/api-clients/pipeline';
import { useDeals } from '@/hooks/useDeals';

export const DEAL_STAGE_OPTIONS = [
    { id: 'qualification', label: 'Qualificação' },
    { id: 'proposal', label: 'Proposta' },
    { id: 'negotiation', label: 'Negociação' },
    { id: 'won', label: 'Ganho' },
    { id: 'lost', label: 'Perdido' },
] as const;

export interface DealModalFormData {
    title: string;
    value: number;
    company: string;
    account_id?: string;
    client_contact_id?: string | null;
    contact_name?: string;
    contact_email?: string;
    contact_phone?: string;
    expected_close_date: string;
    probability: number;
    billing_type: 'direct' | 'indirect';
    custom_fields?: Record<string, unknown>;
}

export function buildInitialDealFormData(deal: Deal): DealModalFormData {
    return {
        title: deal.title,
        value: deal.value,
        company: deal.company,
        account_id: deal.account_id,
        client_contact_id: deal.client_contact_id,
        contact_name: deal.contact_name,
        contact_email: deal.contact_email,
        contact_phone: deal.contact_phone,
        expected_close_date: deal.expected_close_date?.split('T')[0] || '',
        probability: deal.probability || 20,
        billing_type: deal.billing_type || 'direct',
        custom_fields: deal.custom_fields,
    };
}

interface UseDealModalControllerParams {
    initialDeal: Deal;
    isOpen: boolean;
    initialTab: string;
    onClose: () => void;
    onRequestProductsRefresh: () => void;
}

export function useDealModalController({
    initialDeal,
    isOpen,
    initialTab,
    onClose,
    onRequestProductsRefresh,
}: UseDealModalControllerParams) {
    const { duplicateDeal } = useDeals();
    const [deal, setDeal] = useState<Deal>(initialDeal);
    const [activeTab, setActiveTab] = useState(initialTab);
    const [isEditing, setIsEditing] = useState(false);
    const [isLoading, setIsLoading] = useState(false);
    const [isProductsLoading, setIsProductsLoading] = useState(false);
    const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
    const [allContacts, setAllContacts] = useState<Contact[]>([]);
    const [contactsLoaded, setContactsLoaded] = useState(false);

    const [showEmailDrafter, setShowEmailDrafter] = useState(false);
    const [showContractBuilder, setShowContractBuilder] = useState(false);
    const [showLostModal, setShowLostModal] = useState(false);
    const [showWonWizard, setShowWonWizard] = useState(false);
    const [showHandoverModal, setShowHandoverModal] = useState(false);
    const [focusedProposal, setFocusedProposal] = useState<Proposal | null>(null);
    const [showViewProposalModal, setShowViewProposalModal] = useState(false);
    const [proposalsRefreshKey, setProposalsRefreshKey] = useState(0);
    const [formData, setFormData] = useState<DealModalFormData>(() => buildInitialDealFormData(initialDeal));

    const prevDealIdRef = useRef(initialDeal.id);
    const hasProductsRef = useRef((initialDeal.deal_products?.length ?? 0) > 0);
    const refreshRef = useRef(onRequestProductsRefresh);

    useEffect(() => {
        refreshRef.current = onRequestProductsRefresh;
    }, [onRequestProductsRefresh]);

    useEffect(() => {
        hasProductsRef.current = (deal.deal_products?.length ?? 0) > 0;
    }, [deal.deal_products]);

    useEffect(() => {
        const hasIdChanged = prevDealIdRef.current !== initialDeal.id;

        if (hasIdChanged) {
            prevDealIdRef.current = initialDeal.id;
            setDeal(initialDeal);
        } else if (!isEditing) {
            setDeal((prev) => {
                if (
                    JSON.stringify(prev.deal_products) === JSON.stringify(initialDeal.deal_products) &&
                    prev.value === initialDeal.value &&
                    prev.title === initialDeal.title
                ) {
                    return prev;
                }
                return {
                    ...prev,
                    ...initialDeal,
                    deal_products: initialDeal.deal_products || [],
                    owner_profile: initialDeal.owner_profile || prev.owner_profile,
                };
            });
        } else if (!hasProductsRef.current && initialDeal.deal_products?.length) {
            setDeal((prev) => ({
                ...prev,
                deal_products: initialDeal.deal_products,
                owner_profile: initialDeal.owner_profile || prev.owner_profile,
            }));
        }

        if (hasIdChanged || !isEditing) {
            setFormData(buildInitialDealFormData(initialDeal));
        }

        if (!isEditing && isOpen && (hasIdChanged || !hasProductsRef.current)) {
            refreshRef.current();
        }
    }, [initialDeal, isOpen, isEditing]);

    useEffect(() => {
        if (isOpen && accounts.length === 0) {
            getAccounts().then((data) => setAccounts(data));
        }
    }, [isOpen, accounts.length]);

    useEffect(() => {
        if (isOpen && !contactsLoaded) {
            getAccountContacts().then((data) => {
                setAllContacts(data);
                setContactsLoaded(true);
            });
        }
    }, [isOpen, contactsLoaded]);

    useEffect(() => {
        setFormData((prev) => ({
            ...prev,
            value: deal.value,
            account_id: deal.account_id,
            client_contact_id: deal.client_contact_id,
            custom_fields: deal.custom_fields,
        }));
    }, [deal.value, deal.account_id, deal.client_contact_id, deal.custom_fields]);

    const handleAccountChange = (accountId: string) => {
        const selectedAccount = accounts.find((a) => a.id === accountId);
        const nextAccountId = accountId === 'none' ? undefined : accountId;
        const resolveCompany = (fallback: string) =>
            selectedAccount ? selectedAccount.name : accountId === 'none' ? 'Cliente' : fallback;

        setFormData((prev) => ({ ...prev, account_id: nextAccountId, company: resolveCompany(prev.company) }));
        setDeal((prev) => ({ ...prev, account_id: nextAccountId, company: resolveCompany(prev.company || '') }));
    };

    const handleSave = async () => {
        if (!formData.expected_close_date) {
            toast.error('A Data de Previsão de Fechamento é obrigatória!');
            return;
        }
        try {
            setIsLoading(true);
            const updatePayload: Partial<Deal> = {
                title: formData.title,
                account_id: formData.account_id,
                expected_close_date: formData.expected_close_date || undefined,
                probability: formData.probability,
                billing_type: formData.billing_type,
            };
            if (deal.commission_deduction !== undefined && deal.commission_deduction !== null) {
                updatePayload.commission_deduction = deal.commission_deduction;
            }
            await updateDeal(deal.id, updatePayload);
            setDeal((prev) => ({
                ...prev,
                ...updatePayload,
                company:
                    accounts.length > 0 && formData.account_id
                        ? accounts.find((a) => a.id === formData.account_id)?.name || prev.company
                        : prev.company,
            }));
            toast.success('Oportunidade atualizada com sucesso!');
            setIsEditing(false);
        } catch {
            toast.error('Erro ao atualizar oportunidade');
        } finally {
            setIsLoading(false);
        }
    };

    const handleDuplicate = async () => {
        try {
            setIsLoading(true);
            toast.loading('Duplicando oportunidade...', { id: 'duplicating' });
            const newDeal = await duplicateDeal(deal.id);
            if (newDeal) {
                toast.success('Oportunidade duplicada com sucesso!', { id: 'duplicating' });
                onClose();
            } else {
                toast.error('Ocorreu um erro ao duplicar a oportunidade', { id: 'duplicating' });
            }
        } catch {
            toast.error('Ocorreu um erro ao duplicar a oportunidade', { id: 'duplicating' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleStageChange = async (newStage: string) => {
        if (newStage === 'lost') {
            setShowLostModal(true);
            return;
        }
        if (newStage === 'won') {
            setShowWonWizard(true);
            return;
        }
        const probabilityMap: Record<string, number> = {
            qualification: 20,
            proposal: 50,
            negotiation: 80,
            won: 100,
            lost: 0,
        };
        const updates = {
            stage: newStage,
            probability: probabilityMap[newStage] ?? deal.probability,
            won_at: newStage === 'won' ? new Date().toISOString() : undefined,
            lost_at: newStage === 'lost' ? new Date().toISOString() : undefined,
        };
        try {
            await updateDealStage(deal.id, updates.stage, updates.probability);
            setDeal((prev) => ({ ...prev, ...updates }));
            setFormData((prev) => ({ ...prev, probability: updates.probability }));
            toast.success(`Estágio atualizado para ${newStage.toUpperCase()}`);
        } catch {
            toast.error('Erro ao atualizar estágio');
        }
    };

    const handleConfirmLost = async (reason: string, notes: string) => {
        try {
            const updates = {
                stage: 'lost',
                probability: 0,
                lost_at: new Date().toISOString(),
                loss_reason: reason,
                description: deal.description
                    ? `${deal.description}\n\n[MOTIVO DA PERDA]: ${reason}\n${notes}`
                    : `[MOTIVO DA PERDA]: ${reason}\n${notes}`,
            };
            await updateDeal(deal.id, updates);
            setDeal((prev) => ({ ...prev, ...updates }));
            setFormData((prev) => ({ ...prev, probability: updates.probability }));
            toast.error('Oportunidade marcada como PERDIDA.');
            setShowLostModal(false);
            onClose();
        } catch {
            toast.error('Erro ao marcar como perdida.');
        }
    };

    const handleDeleteProposal = async (id: string) => {
        try {
            await deleteProposal(id);
            toast.success('Proposta excluída com sucesso');
            setShowViewProposalModal(false);
            setFocusedProposal(null);
            setProposalsRefreshKey((prev) => prev + 1);
        } catch {
            toast.error('Erro ao excluir proposta');
        }
    };

    const handleUpdateProposalStatus = async (id: string, updates: Partial<Proposal> & Record<string, unknown>) => {
        const confirmed = await updateProposal(id, updates);
        if (!confirmed || confirmed.id !== id) throw new Error('Atualização não confirmada.');
        setFocusedProposal((prev) => (prev?.id === id ? { ...prev, ...confirmed } : prev));
        setProposalsRefreshKey((prev) => prev + 1);
    };

    return {
        deal, setDeal, activeTab, setActiveTab, isEditing, setIsEditing,
        isLoading, isProductsLoading, setIsProductsLoading, accounts, allContacts,
        formData, setFormData, proposalsRefreshKey,
        showEmailDrafter, setShowEmailDrafter,
        showContractBuilder, setShowContractBuilder,
        showLostModal, setShowLostModal,
        showWonWizard, setShowWonWizard,
        showHandoverModal, setShowHandoverModal,
        focusedProposal, setFocusedProposal,
        showViewProposalModal, setShowViewProposalModal,
        handleAccountChange, handleSave, handleDuplicate,
        handleStageChange, handleConfirmLost,
        handleDeleteProposal, handleUpdateProposalStatus,
    };
}
