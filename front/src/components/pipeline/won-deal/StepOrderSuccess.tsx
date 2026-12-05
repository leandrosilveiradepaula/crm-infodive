'use client';

import React from 'react';
import { CheckCircle2, FileText, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';

interface StepOrderSuccessProps {
    isDownloading: boolean;
    onDownloadOrder: () => void;
}

export function StepOrderSuccess({ isDownloading, onDownloadOrder }: StepOrderSuccessProps) {
    return (
        <div className="space-y-6 py-4 text-center animate-in zoom-in-95 duration-300">
            <div className="w-20 h-20 bg-success-subtle dark:bg-success-subtle rounded-full flex items-center justify-center mx-auto mb-4 shadow-inner">
                <CheckCircle2 className="w-10 h-10 text-success-readable dark:text-success-readable" />
            </div>
            <div>
                <h3 className="text-section-title font-semibold text-foreground">Venda Sincronizada!</h3>
                <p className="text-body-ui text-muted-foreground mt-2 px-6">
                    A oportunidade foi consolidada com sucesso. Os pedidos para os distribuidores já estão disponíveis no módulo de Vendas.
                </p>
            </div>

            <Separator className="my-6" />

            <div className="space-y-3">
                <p className="text-metadata-ui font-semibold ds-case-default tracking-normal text-muted-foreground">Automação de Pedidos</p>
                <Button
                    className="w-full bg-primary font-bold text-white h-12 shadow-overlay-ui shadow-primary/20 hover:scale-[1.02] active:scale-[0.98] transition-all"
                    onClick={onDownloadOrder}
                    disabled={isDownloading}
                >
                    {isDownloading ? (
                        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    ) : (
                        <FileText className="w-4 h-4 mr-2" />
                    )}
                    Baixar Formulário Ingram (Excel)
                </Button>
                <p className="text-metadata-ui text-muted-foreground italic">
                    *Arquivo pré-preenchido com dados da Revenda, Cliente e Produtos.
                </p>
            </div>
        </div>
    );
}
