'use client';

import React from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PROPOSAL_STATUS } from '@/lib/constants';
import { Zap, Download, Send, ExternalLink, FileText, Loader2 } from 'lucide-react';
import type { Proposal } from '@/types/proposal';

interface StatusInfo {
    label: string;
    color: string;
}

interface ViewProposalActionsTabProps {
    proposal: Proposal;
    generatingPdf: boolean;
    generatingPpt: boolean;
    generatingDocx: boolean;
    onCopyLink: () => void;
    onSend: () => void;
    onDownloadPdf: () => void;
    onDownloadDocx: () => void;
    onDownloadPpt: () => void;
    onUpdateStatus: (id: string, updates: Partial<Proposal> & Record<string, unknown>) => Promise<void>;
    getStatusInfo: (status: string) => StatusInfo;
}

export const ViewProposalActionsTab: React.FC<ViewProposalActionsTabProps> = ({
    proposal,
    generatingPdf,
    generatingPpt,
    generatingDocx,
    onCopyLink,
    onSend,
    onDownloadPdf,
    onDownloadDocx,
    onDownloadPpt,
    onUpdateStatus,
    getStatusInfo,
}) => {
    const isExporting = generatingPdf || generatingPpt || generatingDocx;

    return (
        <div className="max-w-2xl mx-auto space-y-6">
            {/* Link de Apresentação */}
            <div className="bg-white p-6 rounded-[var(--radius-panel)] border border-border shadow-control-ui">
                <div className="flex items-start gap-4 mb-4">
                    <div className="h-10 w-10 shrink-0 rounded-[var(--radius-panel)] bg-primary/10 text-primary flex items-center justify-center">
                        <ExternalLink className="h-5 w-5" />
                    </div>
                    <div>
                        <h3 className="text-body-ui font-bold text-foreground ds-case-default tracking-normal">Apresentação Pública</h3>
                        <p className="text-body-ui text-muted-foreground mt-1">Gerencie o acesso do cliente à proposta digital.</p>
                    </div>
                </div>

                {proposal.public_token ? (
                    <div className="bg-muted inline-flex items-center h-10 px-3 rounded-[var(--radius-panel)] w-full mb-4 focus-within:ring-2 focus-within:ring-primary/20 border border-border">
                        <span className="text-muted-foreground truncate flex-1 text-body-ui font-mono mr-3">
                            {window.location.origin}/proposals/public/{proposal.public_token}
                        </span>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={onCopyLink}
                            className="shrink-0 h-7 text-metadata-ui font-bold ds-case-default tracking-normal text-primary hover:bg-primary/10 hover:text-primary"
                        >
                            Copiar Link
                        </Button>
                    </div>
                ) : (
                    <div className="bg-primary/10 border border-primary/20 p-4 rounded-[var(--radius-panel)] mb-4 text-body-ui text-primary font-medium">
                        A proposta não possui um link de apresentação pública ativo. Ela deve ser marcada como enviada para gerar o link.
                    </div>
                )}

                <Button
                    onClick={onSend}
                    className="w-full bg-primary hover:bg-primary/90 text-white font-bold tracking-normal h-12 shadow-overlay-ui shadow-primary/20"
                    disabled={proposal.status === PROPOSAL_STATUS.SENT || proposal.status === PROPOSAL_STATUS.SIGNED}
                >
                    <Send className="w-4 h-4 mr-2" />
                    Liberar para o Cliente
                </Button>
            </div>

            {/* Download Actions */}
            <div className="bg-white p-6 rounded-[var(--radius-panel)] border border-border shadow-control-ui">
                <div className="flex items-center gap-4 mb-6">
                    <div className="h-10 w-10 shrink-0 rounded-[var(--radius-panel)] bg-stage-proposal/10 text-stage-proposal flex items-center justify-center">
                        <Download className="h-5 w-5" />
                    </div>
                    <div>
                        <h3 className="text-body-ui font-bold text-foreground font-semibold ds-case-default tracking-normal">Documentos Estáticos</h3>
                        <p className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Exportar versão para apresentação ou impressão.</p>
                    </div>
                </div>

                <div className="flex flex-col md:flex-row gap-2 w-full">
                    <Button
                        onClick={onDownloadPdf}
                        disabled={isExporting}
                        variant="outline"
                        className="flex-1 border-primary/20 text-primary hover:bg-primary/5 font-bold tracking-normal h-10 rounded-[var(--radius-panel)] text-metadata-ui"
                    >
                        {generatingPdf ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> PDF...</> : <><Download className="mr-2 h-4 w-4" /> PDF</>}
                    </Button>

                    <Button
                        onClick={onDownloadDocx}
                        disabled={isExporting}
                        variant="outline"
                        className="flex-1 border-primary/20 text-primary hover:bg-primary/10 font-bold tracking-normal h-10 rounded-[var(--radius-panel)] text-metadata-ui"
                    >
                        {generatingDocx ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> DOCX...</> : <><FileText className="mr-2 h-4 w-4" /> DOCX</>}
                    </Button>

                    <Button
                        onClick={onDownloadPpt}
                        disabled={isExporting}
                        variant="outline"
                        className="flex-1 border-stage-proposal/20 text-stage-proposal hover:bg-stage-proposal/5 font-bold tracking-normal h-10 rounded-[var(--radius-panel)] text-metadata-ui"
                    >
                        {generatingPpt ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> PPT...</> : <><Zap className="mr-2 h-4 w-4" /> PPT</>}
                    </Button>
                </div>
            </div>

            {/* Status Control */}
            <div className="bg-white p-6 rounded-[var(--radius-panel)] border border-border shadow-control-ui">
                <div className="space-y-3">
                    <label className="text-metadata-ui ds-case-default font-bold text-muted-foreground tracking-normal px-1 flex items-center gap-2">
                        <div className="h-1 w-1 bg-muted rounded-full" />
                        Controle de Status
                    </label>
                    <Select
                        value={proposal.status}
                        onValueChange={async (newStatus) => {
                            try {
                                await onUpdateStatus(proposal.id, { status: newStatus as Proposal['status'] });
                                toast.success(`Status atualizado para ${getStatusInfo(newStatus).label}`);
                            } catch (error) {
                                toast.error(error instanceof Error ? error.message : 'Erro ao atualizar proposta');
                            }
                        }}
                    >
                        <SelectTrigger
                            className={`w-full h-12 rounded-[var(--radius-panel)] transition-all duration-300 border shadow-control-ui hover:shadow-card-ui ${proposal.status === PROPOSAL_STATUS.SIGNED ? 'bg-success/5 border-success/20 text-success font-bold' :
                                proposal.status === PROPOSAL_STATUS.REJECTED ? 'bg-destructive/5 border-destructive/20 text-destructive font-bold' :
                                    proposal.status === PROPOSAL_STATUS.SENT ? 'bg-primary/5 border-primary/20 text-primary font-bold' :
                                        'bg-card border-border text-foreground hover:bg-muted font-bold'
                                }`}
                        >
                            <div className="flex items-center gap-3">
                                <div className={`h-2.5 w-2.5 rounded-full ring-2 ring-white shadow-control-ui ${proposal.status === PROPOSAL_STATUS.SIGNED ? 'bg-success' :
                                    proposal.status === PROPOSAL_STATUS.REJECTED ? 'bg-destructive' :
                                        proposal.status === PROPOSAL_STATUS.SENT ? 'bg-primary' :
                                            'bg-muted'
                                    }`} />
                                <SelectValue placeholder="Selecione o Status" />
                            </div>
                        </SelectTrigger>
                        <SelectContent className="font-bold">
                            <SelectItem value={PROPOSAL_STATUS.DRAFT} className="text-muted-foreground ds-case-default text-metadata-ui">Draft (Rascunho)</SelectItem>
                            <SelectItem value={PROPOSAL_STATUS.SENT} className="text-primary ds-case-default text-metadata-ui">Enviada</SelectItem>
                            <SelectItem value={PROPOSAL_STATUS.VIEWED} className="text-stage-proposal ds-case-default text-metadata-ui">Visualizada</SelectItem>
                            <SelectItem value={PROPOSAL_STATUS.SIGNED} className="text-success ds-case-default text-metadata-ui">Assinada (Aceite Manual)</SelectItem>
                            <SelectItem value={PROPOSAL_STATUS.REJECTED} className="text-destructive ds-case-default text-metadata-ui">Rejeitada</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </div>
        </div>
    );
};
