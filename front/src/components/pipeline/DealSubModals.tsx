'use client';

import React from 'react';
import { toast } from 'sonner';
import type { Deal } from '@/types/deal';
import type { Account } from '@/types/account';
import { AIEmailDrafter } from './ai/AIEmailDrafter';
import { ContractBuilder } from '../contracts/ContractBuilder';
import { LostDealModal } from './LostDealModal';
import { WonDealWizard } from './WonDealWizard';
import { TechnicalHandoverModal } from '../handover/TechnicalHandoverModal';
import { ViewProposalModal } from '../proposals/ViewProposalModal';
import type { useDealModalController } from './useDealModalController';

type DealModalController = ReturnType<typeof useDealModalController>;

interface DealSubModalsProps {
    controller: DealModalController;
    distributors: Account[];
    onContractSaved: () => void;
}

export function DealSubModals({ controller, distributors, onContractSaved }: DealSubModalsProps) {
    const {
        deal, setDeal,
        showEmailDrafter, setShowEmailDrafter,
        showContractBuilder, setShowContractBuilder,
        showLostModal, setShowLostModal, handleConfirmLost,
        showWonWizard, setShowWonWizard,
        showHandoverModal, setShowHandoverModal,
        focusedProposal, setFocusedProposal,
        showViewProposalModal, setShowViewProposalModal,
        handleDeleteProposal, handleUpdateProposalStatus,
    } = controller;

    return (
        <>
            {showEmailDrafter && <AIEmailDrafter deal={deal} onClose={() => setShowEmailDrafter(false)} />}

            {showContractBuilder && (
                <ContractBuilder
                    deal={deal}
                    onClose={() => setShowContractBuilder(false)}
                    onSaved={() => {
                        setShowContractBuilder(false);
                        toast.success('Rascunho do contrato salvo.');
                        onContractSaved();
                    }}
                />
            )}

            {showLostModal && (
                <LostDealModal
                    deal={deal}
                    isOpen={showLostModal}
                    onClose={() => setShowLostModal(false)}
                    onConfirm={handleConfirmLost}
                />
            )}

            {showWonWizard && (
                <WonDealWizard
                    deal={deal}
                    isOpen={showWonWizard}
                    onClose={() => setShowWonWizard(false)}
                    onSuccess={(updatedDeal: Deal) => {
                        setDeal(updatedDeal);
                        setShowHandoverModal(true);
                    }}
                />
            )}

            {showHandoverModal && <TechnicalHandoverModal deal={deal} onClose={() => setShowHandoverModal(false)} />}

            {focusedProposal && (
                <ViewProposalModal
                    proposal={focusedProposal}
                    distributors={distributors}
                    isOpen={showViewProposalModal}
                    onClose={() => {
                        setShowViewProposalModal(false);
                        setFocusedProposal(null);
                    }}
                    onDelete={handleDeleteProposal}
                    onUpdateStatus={handleUpdateProposalStatus}
                />
            )}
        </>
    );
}
