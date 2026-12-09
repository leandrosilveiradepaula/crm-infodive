'use client';

import { useState, useCallback, useEffect } from 'react';
import type React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { Deal } from '@/types/deal';
import type { ProposalEditorState, SectionDef } from '@/hooks/useProposalEditorState';
import { useProposalPpt } from '@/hooks/useProposalPpt';
import { useProposalDocx } from '@/hooks/useProposalDocx';
import { getOrganizationTheme } from '@/api-clients/theme';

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

interface UseProposalSaveParams {
    deal: Deal;
    state: ProposalEditorState;
    activeSections: SectionDef[];
    setGenerating: (value: boolean) => void;
    exportRefs: ExportRefs;
}

export function useProposalSave({
    deal,
    state,
    activeSections,
    setGenerating,
    exportRefs,
}: UseProposalSaveParams) {
    const router = useRouter();
    const [orgTheme, setOrgTheme] = useState<{ theme_primary: string | null; theme_accent: string | null }>({
        theme_primary: null,
        theme_accent: null,
    });
    const [isSaving, setIsSaving] = useState(false);

    useEffect(() => {
        getOrganizationTheme().then(setOrgTheme);
    }, []);

    const { generatingPpt, handleDownloadPpt } = useProposalPpt();
    const { generatingDocx, handleDownloadDocx } = useProposalDocx();

    const handleSave = useCallback(async () => {
        setIsSaving(true);
        try {
            const response = await fetch('/api/proposals/save-draft', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dealId: deal.id,
                    activeSections: activeSections.map((s) => s.id),
                    editableTexts: state.editableTexts,
                    config: state.config,
                    aiSummary: state.aiSummary || undefined,
                }),
            });
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.details || errorData.error || 'Erro ao salvar');
            }
            toast.success('Rascunho salvo!');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro ao salvar rascunho');
        } finally {
            setIsSaving(false);
        }
    }, [deal.id, activeSections, state]);

    const handleGenerate = useCallback(async () => {
        setGenerating(true);
        try {
            const response = await fetch('/api/proposals/generate-pdf', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    dealId: deal.id,
                    activeSections: activeSections.map((s) => s.id),
                    editableTexts: state.editableTexts,
                    config: state.config,
                    aiSummary: state.aiSummary || undefined,
                }),
            });
            if (!response.ok) throw new Error((await response.json()).error || 'Erro ao gerar PDF');
            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `proposta-${response.headers.get('X-Proposal-Number') || 'draft'}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            window.URL.revokeObjectURL(url);
            toast.success('PDF gerado com sucesso!');
            setTimeout(() => router.push(`/pipeline?dealId=${deal.id}&tab=proposals`), 1500);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro ao gerar proposta');
        } finally {
            setGenerating(false);
        }
    }, [deal.id, activeSections, state, setGenerating, router]);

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
        orgTheme,
        isSaving,
        generatingPpt,
        generatingDocx,
        handleSave,
        handleGenerate,
        handleGeneratePpt,
        handleGenerateDocx,
    };
}
