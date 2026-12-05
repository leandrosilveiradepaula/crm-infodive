'use client';

import React, { useState } from 'react';
import { Check, FileText, Loader2, Sparkles, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { processInvoiceAction, type ExtractedInvoiceData } from '@/api-clients/sales';
import { formatCurrency } from '@/utils/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';

interface InvoiceUploadModalProps {
    open: boolean;
    orderId: string | null;
    onOpenChange: (open: boolean) => void;
    onSuccess: () => Promise<void>;
}

export function InvoiceUploadModal({
    open,
    orderId,
    onOpenChange,
    onSuccess,
}: InvoiceUploadModalProps) {
    const [uploadingInvoice, setUploadingInvoice] = useState(false);
    const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
    const [capturedData, setCapturedData] = useState<ExtractedInvoiceData | null>(null);

    const resetAndClose = () => {
        onOpenChange(false);
        setCapturedData(null);
        setInvoiceFile(null);
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setCapturedData(null);
        if (!/\.(xml|pdf)$/i.test(file.name)) {
            setInvoiceFile(null);
            toast.error('Selecione XML de NF-e ou DANFE PDF.');
            return;
        }
        setInvoiceFile(file);
        toast.info('Arquivo selecionado. Clique em Analisar para validar os dados.');
    };

    const handleProcessInvoice = async (isConfirmation = false) => {
        if (!orderId || !invoiceFile) return;
        setUploadingInvoice(true);
        try {
            const formData = new FormData();
            formData.append('file', invoiceFile);
            formData.append('confirmSave', isConfirmation.toString());

            const result = await processInvoiceAction(orderId, formData);

            if (result.success) {
                if (isConfirmation) {
                    if (result.warning) toast.warning(result.warning);
                    else toast.success('Nota Fiscal salva e pedido atualizado!');
                    resetAndClose();
                    await onSuccess();
                } else if (result.extractedData) {
                    setCapturedData(result.extractedData);
                    toast.success('Análise concluída! Verifique os dados.');
                } else {
                    toast.warning('PDF analisado, mas não foi possível extrair dados automaticamente.');
                }
            } else {
                toast.error('Erro ao processar NF: ' + result.error);
            }
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : 'Erro desconhecido';
            toast.error('Erro de rede ao processar NF: ' + message);
        } finally {
            setUploadingInvoice(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>Upload de Nota Fiscal (XML/PDF)</DialogTitle>
                    <DialogDescription>
                        Faça o upload da NF para atualizar o status do pedido. O sistema tentará capturar o número da nota automaticamente (XML NFe).
                    </DialogDescription>
                </DialogHeader>

                <div className={`py-8 flex flex-col items-center justify-center border-2 border-dashed rounded-[var(--radius-panel)] transition-all relative ${invoiceFile ? 'border-success/50 bg-success-subtle' : 'border-border bg-muted/20 hover:border-primary/50'}`}>
                    {invoiceFile ? (
                        <div className="flex flex-col items-center">
                            <div className="bg-success text-primary-foreground p-2 rounded-full mb-2">
                                <Check className="w-5 h-5" />
                            </div>
                            <p className="text-body-ui font-bold text-success-readable">{invoiceFile.name}</p>
                            <button
                                type="button"
                                onClick={() => {
                                    setInvoiceFile(null);
                                    setCapturedData(null);
                                }}
                                className="text-metadata-ui ds-case-default font-bold text-muted-foreground hover:text-destructive-readable mt-2"
                            >
                                Trocar Arquivo
                            </button>
                        </div>
                    ) : (
                        <>
                            <Upload className="w-10 h-10 text-muted-foreground mb-2" />
                            <p className="text-body-ui font-medium">Selecione ou arraste o arquivo da NF</p>
                            <p className="text-metadata-ui text-muted-foreground mt-1 ds-case-default font-bold tracking-normal">Suporta XML e PDF</p>
                        </>
                    )}
                    <input type="file" className="absolute inset-0 opacity-0 cursor-pointer" accept=".xml,.pdf" onChange={handleFileChange} />
                </div>

                {capturedData && (
                    <div className="mt-6 border-t pt-6">
                        <div className="rounded-[var(--radius-panel)] border border-primary/20 bg-card p-5 space-y-4 shadow-control-ui ring-1 ring-primary/5">
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-primary font-bold text-metadata-ui ds-case-default tracking-normal">
                                    <Sparkles className="w-3 h-3" />
                                    Review de Dados Capturados
                                </div>
                                <Badge variant="outline" className="bg-success-subtle text-success-readable border-none text-metadata-ui">VALIDADO</Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-y-4 gap-x-6">
                                <div className="space-y-1">
                                    <p className="text-metadata-ui text-muted-foreground ds-case-default font-bold tracking-normal">Número da NF</p>
                                    <p className="text-body-ui font-semibold text-foreground">{capturedData.number}</p>
                                </div>
                                <div className="space-y-1 text-right">
                                    <p className="text-metadata-ui text-muted-foreground ds-case-default font-bold tracking-normal">Data Emissão</p>
                                    <p className="text-body-ui font-semibold text-foreground">{capturedData.date}</p>
                                </div>
                                <div className="col-span-2 py-2 border-y border-border/50">
                                    <p className="text-metadata-ui text-muted-foreground ds-case-default font-bold tracking-normal mb-1 font-mono">Emitente / Fornecedor</p>
                                    <p className="text-body-ui font-medium text-foreground truncate">{capturedData.issuer}</p>
                                </div>
                                <div className="col-span-2 bg-muted/30 p-3 rounded-[var(--radius-panel)] flex justify-between items-center">
                                    <p className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Valor Total da NF</p>
                                    <p className="text-section-title font-semibold text-primary">{formatCurrency(capturedData.total)}</p>
                                </div>

                                {capturedData.boletos && capturedData.boletos.length > 0 && (
                                    <div className="col-span-2 mt-2 border-t pt-4">
                                        <p className="text-metadata-ui text-primary ds-case-default font-bold tracking-normal mb-3 flex items-center gap-2">
                                            <FileText className="w-3 h-3" />
                                            Boletos / Parcelas ({capturedData.boletos.length})
                                        </p>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                                            {capturedData.boletos.map((boleto, idx) => (
                                                <div key={idx} className="bg-background border border-primary/10 rounded-[var(--radius-panel)] p-3 flex flex-col items-center justify-center text-center shadow-control-ui hover:border-primary/30 transition-colors">
                                                    <Badge variant="outline" className="mb-2 text-metadata-ui tracking-normal bg-primary/5 text-primary border-primary/20">PARCELA {idx + 1}</Badge>
                                                    <span className="text-body-ui font-semibold text-foreground">{formatCurrency(boleto.amount)}</span>
                                                    <span className="text-metadata-ui text-muted-foreground font-bold font-mono mt-1">Venc: <span className="text-primary">{boleto.dueDate}</span></span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                <DialogFooter className="mt-8">
                    <Button variant="ghost" className="text-muted-foreground" onClick={resetAndClose}>
                        Cancelar
                    </Button>

                    {invoiceFile && !capturedData && (
                        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-6 shadow-overlay-ui shadow-primary/20" disabled={uploadingInvoice} onClick={() => handleProcessInvoice(false)}>
                            {uploadingInvoice ? (
                                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Analisando documento...</>
                            ) : (
                                <><Sparkles className="w-4 h-4 mr-2" />Analisar XML/PDF</>
                            )}
                        </Button>
                    )}

                    {capturedData && (
                        <Button className="bg-primary hover:bg-primary/90 text-primary-foreground font-bold px-8 shadow-overlay-ui shadow-primary/20" disabled={uploadingInvoice} onClick={() => handleProcessInvoice(true)}>
                            {uploadingInvoice ? (
                                <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Gravando...</>
                            ) : (
                                <><Check className="w-4 h-4 mr-2" />Confirmar e Salvar NF</>
                            )}
                        </Button>
                    )}
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
