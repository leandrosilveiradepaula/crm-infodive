'use client';

import { useState, useCallback, useRef } from 'react';
import type React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { Deal } from '@/types/deal';
import type { ProposalEditorState, SectionDef } from '@/hooks/useProposalEditorState';
import type { ProposalContent } from '@crm/back/contracts/proposal-document';
import { downloadProposalPdf, saveProposal } from '@/api-clients/proposals';
import { useProposalPpt } from '@/hooks/useProposalPpt';
import { useProposalDocx } from '@/hooks/useProposalDocx';

interface ExportRefs {
    coverRef: React.RefObject<HTMLDivElement | null>;
    overviewRef: React.RefObject<HTMLDivElement | null>;
    hardwareRef: React.RefObject<HTMLDivElement | null>;
    softwareRef: React.RefObject<HTMLDivElement | null>;
    investmentRef: React.RefObject<HTMLDivElement | null>;
    differentialsRef: React.RefObject<HTMLDivElement | null>;
    confidentialityRef: React.RefObject<HTMLDivElement | null>;
    customNotesRef: React.RefObject<HTMLDivElement | null>;
}

export interface EditedProposal {
    id: string;
    revision: number;
}

interface UseProposalSaveParams {
    deal: Deal;
    proposal: EditedProposal | null;
    state: ProposalEditorState;
    activeSections: SectionDef[];
    setGenerating: (value: boolean) => void;
    exportRefs: ExportRefs;
}

function toContent(state: ProposalEditorState, activeSections: SectionDef[]): ProposalContent {
    return {
        activeSections: activeSections.map((section) => section.id),
        editableTexts: state.editableTexts,
        config: state.config,
        aiSummary: state.aiSummary || undefined,
        objectives: state.objectives.length ? state.objectives : undefined,
        simplifiedProductNames: Object.keys(state.simplifiedProductNames).length ? state.simplifiedProductNames : undefined,
        softwareHighlights: state.softwareHighlights.length ? state.softwareHighlights : undefined,
        benefitTiles: state.benefitTiles.length ? state.benefitTiles : undefined,
    };
}

export function useProposalSave({ deal, proposal, state, activeSections, setGenerating, exportRefs }: UseProposalSaveParams) {
    const router = useRouter();
    const [isSaving, setIsSaving] = useState(false);
    // After the first save, the following ones are new versions of the same Proposal.
    const edited = useRef<EditedProposal | null>(proposal);

    const { generatingPpt, handleDownloadPpt } = useProposalPpt();
    const { generatingDocx, handleDownloadDocx } = useProposalDocx();

    const persist = useCallback(async () => {
        const content = toContent(state, activeSections);
        const saved = await saveProposal(edited.current
            ? { mode: 'new_version', proposal_id: edited.current.id, revision: edited.current.revision, content }
            : { mode: 'create', deal_id: deal.id, content });
        edited.current = { id: saved.id, revision: saved.revision };
        return saved;
    }, [deal.id, state, activeSections]);

    const handleSave = useCallback(async () => {
        setIsSaving(true);
        try {
            const saved = await persist();
            toast.success(`${saved.number} salva (versão ${saved.current_version}).`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro ao salvar rascunho');
        } finally {
            setIsSaving(false);
        }
    }, [persist]);

    const handleGenerate = useCallback(async () => {
        setGenerating(true);
        let savedNumber: string | null = null;
        try {
            const saved = await persist();
            savedNumber = saved.number;
            await downloadProposalPdf(saved.id, saved.current_version, `proposta-${saved.number}.pdf`);
            toast.success('PDF gerado com sucesso!');
            setTimeout(() => router.push(`/pipeline?dealId=${deal.id}&tab=proposals`), 1500);
        } catch (error) {
            const reason = error instanceof Error ? error.message : 'Erro ao gerar proposta';
            toast.error(savedNumber ? `${savedNumber} foi salva, mas o PDF falhou: ${reason}` : reason);
        } finally {
            setGenerating(false);
        }
    }, [deal.id, persist, setGenerating, router]);

    const handleGeneratePpt = useCallback(async () => {
        handleDownloadPpt(
            {
                id: 'draft',
                title: state.editableTexts.proposalTitle,
                company_name: deal.company,
                createdAt: new Date().toISOString(),
                content: {
                    config: state.config,
                    editableTexts: state.editableTexts,
                    aiSummary: state.aiSummary,
                    objectives: state.objectives,
                    activeSections: activeSections.map((s) => s.id),
                },
            },
            exportRefs,
        );
    }, [deal.company, state, activeSections, handleDownloadPpt, exportRefs]);

    const handleGenerateDocx = useCallback(async () => {
        handleDownloadDocx({
            id: 'draft',
            title: state.editableTexts.proposalTitle,
            company_name: deal.company,
            createdAt: new Date().toISOString(),
            products_json: deal.deal_products || [],
            content: {
                config: state.config,
                editableTexts: state.editableTexts,
                aiSummary: state.aiSummary,
                objectives: state.objectives,
                simplifiedProductNames: state.simplifiedProductNames,
                activeSections: activeSections.map((s) => s.id),
            },
        });
    }, [deal, state, activeSections, handleDownloadDocx]);

    return {
        isSaving,
        generatingPpt,
        generatingDocx,
        handleSave,
        handleGenerate,
        handleGeneratePpt,
        handleGenerateDocx,
    };
}
