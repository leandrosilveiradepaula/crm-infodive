'use client';

import React, { useState, useEffect } from 'react';
import { CheckCircle2, ArrowRight, DollarSign, Loader2 } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import type { Deal } from '@/types/deal';
import type { EntityDocument } from '@crm/back/contracts/document';
import { convertDealToSalesOrdersAction, downloadDistributorOrderAction } from '@/api-clients/sales';
import { uploadDealDocument, getDealDetails } from '@/api-clients/pipeline';
import { getOrgSettings as fetchOrgSettings } from '@/api-clients/settings';
import {
    INITIAL_WON_DEAL_FORM_DATA,
    type EvidenceCategory,
    type WonDealFormData,
} from './won-deal/wonDealTypes';
import { StepSummary } from './won-deal/StepSummary';
import { StepEvidenceUpload } from './won-deal/StepEvidenceUpload';
import { StepOrderReview } from './won-deal/StepOrderReview';
import { StepOrderSuccess } from './won-deal/StepOrderSuccess';

interface WonDealWizardProps {
    deal: Deal;
    isOpen: boolean;
    onClose: () => void;
    onSuccess: (deal: Deal) => void;
}

export function WonDealWizard({ deal, isOpen, onClose, onSuccess }: WonDealWizardProps) {
    const [step, setStep] = useState(1);
    const [isLoading, setIsLoading] = useState(false);
    const [isUploading, setIsUploading] = useState(false);
    const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
    const [evidenceCategory, setEvidenceCategory] = useState<EvidenceCategory>('email_confirmacao');
    const [uploadedDoc, setUploadedDoc] = useState<EntityDocument | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isDownloading, setIsDownloading] = useState(false);
    const [closedAt, setClosedAt] = useState<string | null>(null);
    const [formData, setFormData] = useState<WonDealFormData>(INITIAL_WON_DEAL_FORM_DATA);

    useEffect(() => {
        if (!isOpen || !deal.id) return;

        const loadFullDetails = async () => {
            setIsLoading(true);
            try {
                const fullDeal = await getDealDetails(deal.id);
                if (!fullDeal) return;

                const contacts = fullDeal.account?.contacts || [];
                const primaryContact = contacts.find((c) => c.is_primary) || contacts[0];
                const address = fullDeal.account
                    ? `${fullDeal.account.street || ''}, ${fullDeal.account.number || ''} ${fullDeal.account.complement || ''}`.trim()
                    : '';

                setFormData((prev) => ({
                    ...prev,
                    userName: fullDeal.account?.name || fullDeal.company || '',
                    userCnpj: fullDeal.account?.cnpj || '',
                    userIe: fullDeal.account?.ie || '',
                    userAddress: address,
                    userNeighborhood: fullDeal.account?.neighborhood || '',
                    userZip: fullDeal.account?.zip || '',
                    userCity: fullDeal.account?.city || '',
                    userState: fullDeal.account?.state || '',
                    userContact: primaryContact?.name || fullDeal.contact_name || '',
                    userPhone: primaryContact?.mobile_phone || primaryContact?.landline_phone || fullDeal.contact_phone || '',
                    userEmail: primaryContact?.email || fullDeal.contact_email || '',
                    products: (fullDeal.deal_products || []).map((p) => ({
                        sku: p.sku || p.name,
                        quantity: p.quantity || 1,
                        unitPrice: p.unit_price || 0,
                    })),
                }));
            } catch {
                toast.error('Erro ao carregar detalhes da oportunidade.');
            } finally {
                setIsLoading(false);
            }
        };

        loadFullDetails();

        fetchOrgSettings().then((settings) => {
            setFormData((prev) => ({
                ...prev,
                dealerName: settings.name || '',
                dealerCnpj: settings.cnpj || '',
            }));
        });
    }, [isOpen, deal.id]);

    const distributors = Array.from(new Set((deal.deal_products || []).map((p) => p.distributor_id))).filter(Boolean);
    const totalValue = (deal.deal_products || []).reduce((sum, p) => sum + p.unit_price * p.quantity, 0);

    const handleSelectFile = (file: File | null) => {
        setEvidenceFile(file);
        if (file && file.type.startsWith('image/')) {
            setPreviewUrl(URL.createObjectURL(file));
        } else {
            setPreviewUrl(null);
        }
    };

    const handleUpload = async () => {
        if (!evidenceFile) return;

        setIsUploading(true);
        try {
            const payload = new FormData();
            payload.append('file', evidenceFile);
            payload.append('category', evidenceCategory);
            payload.append('description', `Evidência de fechamento: ${deal.title}`);

            const result = await uploadDealDocument(deal.id, payload);
            setUploadedDoc(result);
            toast.success('Evidência enviada com sucesso!');
        } catch (error) {
            toast.error('Erro ao enviar evidência: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setIsUploading(false);
        }
    };

    const handleConfirm = async () => {
        if (!uploadedDoc) {
            toast.error('É obrigatório anexar uma evidência de fechamento.');
            setStep(2);
            return;
        }

        setIsLoading(true);
        try {
            const result = await convertDealToSalesOrdersAction(deal.id, formData, uploadedDoc.id);
            if (!result.success) {
                throw new Error(result.error || 'Erro ao gerar pedidos');
            }
            if (!result.won_at) throw new Error('Fechamento não confirmado. Recarregue a oportunidade.');
            setClosedAt(result.won_at);
            if (result.warning) toast.warning(result.warning);
            else toast.success('Parabéns! Venda consolidada e pedidos gerados.');
            setStep(4);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Erro ao processar fechamento');
        } finally {
            setIsLoading(false);
        }
    };

    const handleDownloadOrder = async () => {
        setIsDownloading(true);
        try {
            const result = await downloadDistributorOrderAction(deal.id, formData);
            if (result.success && result.base64) {
                const link = document.createElement('a');
                link.href = `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${result.base64}`;
                link.download = result.fileName || 'pedido.xlsx';
                link.click();
                toast.success('Pedido baixado com sucesso!');
            } else {
                throw new Error((!result.success ? result.error : null) || 'Erro ao gerar arquivo');
            }
        } catch (error) {
            toast.error('Erro no download: ' + (error instanceof Error ? error.message : String(error)));
        } finally {
            setIsDownloading(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-2xl p-0 gap-0 bg-background border-border overflow-hidden">
                <div className="bg-success p-8 text-white relative">
                    <div className="absolute top-0 right-0 p-8 opacity-10">
                        <DollarSign className="w-32 h-32" />
                    </div>
                    <div className="relative z-10">
                        <div className="bg-white/20 w-12 h-12 rounded-[var(--radius-panel)] flex items-center justify-center mb-4">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <DialogTitle className="text-metric-ui font-bold">Consolidar Venda</DialogTitle>
                        <DialogDescription className="text-white/80 mt-1">
                            {deal.title} • {deal.company}
                        </DialogDescription>
                    </div>
                </div>

                <div className="p-8">
                    {step === 1 && <StepSummary totalValue={totalValue} distributorCount={distributors.length} />}
                    {step === 2 && (
                        <StepEvidenceUpload
                            evidenceCategory={evidenceCategory}
                            onCategoryChange={setEvidenceCategory}
                            evidenceFile={evidenceFile}
                            previewUrl={previewUrl}
                            uploadedDoc={uploadedDoc}
                            isUploading={isUploading}
                            onSelectFile={handleSelectFile}
                            onUpload={handleUpload}
                            onClearUploaded={() => { setUploadedDoc(null); setEvidenceFile(null); }}
                        />
                    )}
                    {step === 3 && <StepOrderReview formData={formData} setFormData={setFormData} />}
                    {step === 4 && <StepOrderSuccess isDownloading={isDownloading} onDownloadOrder={handleDownloadOrder} />}
                </div>

                <DialogFooter className="p-6 bg-muted/30 border-t border-border mt-0">
                    {step === 4 ? (
                        <Button
                            className="w-full bg-success hover:bg-success text-white font-bold h-11"
                            onClick={() => {
                                onSuccess({
                                    ...deal,
                                    stage: 'won',
                                    probability: 100,
                                    won_at: closedAt || deal.won_at,
                                });
                                onClose();
                            }}
                        >
                            Concluir e Ir para Pipeline
                        </Button>
                    ) : (
                        <>
                            <Button variant="ghost" onClick={onClose} disabled={isLoading || isUploading}>
                                Cancelar
                            </Button>
                            <div className="flex gap-2">
                                {step > 1 && (
                                    <Button variant="outline" onClick={() => setStep(step - 1)} disabled={isLoading || isUploading}>
                                        Voltar
                                    </Button>
                                )}
                                {step < 3 ? (
                                    <Button
                                        className="bg-success hover:bg-success text-white font-bold"
                                        onClick={() => setStep(step + 1)}
                                        disabled={step === 2 && !uploadedDoc}
                                    >
                                        {step === 1 ? 'Próximo: Evidência' : 'Próximo: Dados do Pedido'}
                                        <ArrowRight className="w-4 h-4 ml-2" />
                                    </Button>
                                ) : (
                                    <Button
                                        className="bg-success hover:bg-success text-white font-bold min-w-[140px]"
                                        onClick={handleConfirm}
                                        disabled={isLoading || !uploadedDoc}
                                    >
                                        {isLoading ? (
                                            <>
                                                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                                Processando...
                                            </>
                                        ) : (
                                            'Confirmar & Efetivar'
                                        )}
                                    </Button>
                                )}
                            </div>
                        </>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
