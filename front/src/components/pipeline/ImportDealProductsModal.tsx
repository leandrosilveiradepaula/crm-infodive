'use client';

import React, { useState, useRef } from 'react';
import { X, Upload, FileSpreadsheet, Loader, FileCode, ImageIcon } from 'lucide-react';
import type { ColumnMapping } from '@/utils/excelParser';
import type { Product } from '@/types/product';
import {
    buildImportPreviewAndPayload,
    parseImportFile,
    type ProductItem,
    type SpreadsheetRow,
} from './importDealProductsHelpers';
import { ImportMappingStep, ImportPreviewStep } from './ImportProductsSteps';

export type { ProductItem };

interface ImportDealProductsModalProps {
    onClose: () => void;
    onImport: (products: ProductItem[]) => void;
    targetProduct?: ProductItem;
}

type Step = 'upload' | 'mapping' | 'preview' | 'processing';

export const ImportDealProductsModal: React.FC<ImportDealProductsModalProps> = ({
    onClose,
    onImport,
    targetProduct,
}) => {
    const fileInputRef = useRef<HTMLInputElement>(null);

    const [step, setStep] = useState<Step>('upload');
    const [rows, setRows] = useState<SpreadsheetRow[]>([]);
    const [headers, setHeaders] = useState<string[]>([]);
    const [mapping, setMapping] = useState<ColumnMapping>({});
    const [error, setError] = useState<string | null>(null);

    const [isBundle, setIsBundle] = useState(false);
    const [importPrices, setImportPrices] = useState(true);
    const [importAsSingleUnit, setImportAsSingleUnit] = useState(false);
    const [selectedBundleProduct, setSelectedBundleProduct] = useState<Product | null>(null);
    const [previewProducts, setPreviewProducts] = useState<ProductItem[]>([]);
    const [importPayload, setImportPayload] = useState<ProductItem[]>([]);

    const handleFileSelect = async (selectedFile: File) => {
        try {
            setError(null);
            const parsed = await parseImportFile(selectedFile, () => setStep('processing'));
            setHeaders(parsed.headers);
            setRows(parsed.rows);
            setMapping(parsed.mapping);
            setStep('mapping');
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            setStep('upload');
        }
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const droppedFile = e.dataTransfer.files[0];
        if (droppedFile) handleFileSelect(droppedFile);
    };

    const handlePreview = () => {
        try {
            setError(null);
            const result = buildImportPreviewAndPayload({
                rows,
                mapping,
                headers,
                importPrices,
                importAsSingleUnit,
                isBundle,
                targetProduct,
                selectedBundleProduct,
            });
            setImportPayload(result.importPayload);
            setPreviewProducts(result.previewProducts);
            setStep('preview');
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        }
    };

    const handleConfirmImport = async () => {
        if (!onImport) {
            setError('Ação de importação indisponível.');
            return;
        }
        setStep('processing');
        try {
            await onImport(importPayload);
        } catch {
            setError('Falha ao processar importação.');
            setStep('preview');
        }
    };

    return (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
            <div className="bg-card rounded-[32px] border border-border shadow-card-ui max-w-2xl w-full max-h-[90vh] overflow-y-auto text-foreground">
                <div className="p-8 border-b border-border flex justify-between items-center">
                    <div>
                        <h2 className="text-page-title font-semibold text-foreground">Importar Itens</h2>
                        <p className="text-metadata-ui text-muted-foreground font-bold ds-case-default tracking-normal">Processamento multimodal (XLSX, CSV, XML, Print, PDF)</p>
                    </div>
                    <button onClick={onClose} className="p-2 hover:bg-muted rounded-[var(--radius-panel)] transition-colors">
                        <X className="text-muted-foreground" />
                    </button>
                </div>

                {error && (
                    <div className="mx-8 mt-4 p-4 bg-destructive/10 border border-destructive/20 rounded-[var(--radius-panel)] text-destructive-readable text-body-ui">
                        {error}
                    </div>
                )}

                {step === 'upload' && (
                    <div className="p-8">
                        <div
                            onDrop={handleDrop}
                            onDragOver={(e) => e.preventDefault()}
                            className="border-2 border-dashed border-border rounded-[var(--radius-panel)] p-12 text-center hover:border-primary/50 transition-colors cursor-pointer group bg-muted/10"
                            onClick={() => fileInputRef.current?.click()}
                        >
                            <div className="h-20 w-20 bg-primary/20 rounded-full flex items-center justify-center mx-auto mb-4 group-hover:scale-110 transition-transform">
                                <Upload className="h-10 w-10 text-primary" />
                            </div>
                            <p className="text-section-title font-semibold text-foreground mb-2">Arraste seus arquivos aqui</p>
                            <p className="text-body-ui text-muted-foreground font-bold mb-4">ou clique para selecionar</p>
                            <div className="flex items-center justify-center gap-4 text-metadata-ui text-muted-foreground font-mono">
                                <span className="flex items-center gap-1"><FileSpreadsheet className="h-3 w-3" /> XLSX/CSV</span>
                                <span className="flex items-center gap-1"><FileCode className="h-3 w-3" /> XML</span>
                                <span className="flex items-center gap-1"><ImageIcon className="h-3 w-3" /> IMG/PDF</span>
                            </div>
                        </div>
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".xlsx,.csv,.xml,.png,.jpg,.jpeg,.webp,.pdf"
                            onChange={(e) => e.target.files?.[0] && handleFileSelect(e.target.files[0])}
                            className="hidden"
                        />
                    </div>
                )}

                {step === 'mapping' && (
                    <ImportMappingStep
                        headers={headers}
                        rows={rows}
                        mapping={mapping}
                        onMappingChange={setMapping}
                        targetProduct={targetProduct}
                        isBundle={isBundle}
                        onBundleChange={setIsBundle}
                        selectedBundleProduct={selectedBundleProduct}
                        onSelectBundleProduct={setSelectedBundleProduct}
                        importPrices={importPrices}
                        onImportPricesChange={setImportPrices}
                        importAsSingleUnit={importAsSingleUnit}
                        onImportAsSingleUnitChange={setImportAsSingleUnit}
                        onBack={() => setStep('upload')}
                        onContinue={handlePreview}
                    />
                )}

                {step === 'preview' && (
                    <ImportPreviewStep
                        previewProducts={previewProducts}
                        onBack={() => setStep('mapping')}
                        onConfirm={handleConfirmImport}
                    />
                )}

                {step === 'processing' && (
                    <div className="p-12 text-center">
                        <Loader className="h-10 w-10 text-primary animate-spin mx-auto mb-4" />
                        <p className="text-section-title font-semibold text-foreground">Processando...</p>
                    </div>
                )}
            </div>
        </div>
    );
};
