'use client';

import React from 'react';
import { ArrowRight, CheckCircle2, FileText, Loader2, Paperclip } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { EntityDocument } from '@crm/back/contracts/document';
import type { EvidenceCategory } from './wonDealTypes';

interface StepEvidenceUploadProps {
    evidenceCategory: EvidenceCategory;
    onCategoryChange: (category: EvidenceCategory) => void;
    evidenceFile: File | null;
    previewUrl: string | null;
    uploadedDoc: EntityDocument | null;
    isUploading: boolean;
    onSelectFile: (file: File | null) => void;
    onUpload: () => void;
    onClearUploaded: () => void;
}

export function StepEvidenceUpload({
    evidenceCategory,
    onCategoryChange,
    evidenceFile,
    previewUrl,
    uploadedDoc,
    isUploading,
    onSelectFile,
    onUpload,
    onClearUploaded,
}: StepEvidenceUploadProps) {
    return (
        <div className="space-y-6">
            <div className="flex items-center gap-2 mb-2">
                <div className="p-1.5 bg-primary/10 rounded-[var(--radius-panel)]">
                    <FileText className="w-4 h-4 text-primary" />
                </div>
                <h4 className="text-body-ui font-bold text-foreground">Comprovação de Fechamento</h4>
            </div>

            <p className="text-metadata-ui text-muted-foreground">
                Para prosseguir, é obrigatório anexar um documento que comprove o aceite do cliente.
            </p>

            <div className="space-y-4">
                <div className="space-y-2">
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default">Tipo de Evidência</p>
                    <Select
                        value={evidenceCategory}
                        onValueChange={(value) => onCategoryChange(value as EvidenceCategory)}
                    >
                        <SelectTrigger className="w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="email_confirmacao">E-mail de &ldquo;De Acordo&rdquo;</SelectItem>
                            <SelectItem value="ordem_compra">Ordem de Compra (PO)</SelectItem>
                            <SelectItem value="proposta_assinada">Proposta Assinada</SelectItem>
                        </SelectContent>
                    </Select>
                </div>

                {!uploadedDoc ? (
                    <div className="space-y-4">
                        <div className="relative border-2 border-dashed border-border rounded-[var(--radius-panel)] p-8 text-center bg-muted/20 hover:border-primary/50 transition-colors">
                            <div className="w-12 h-12 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-3">
                                <Paperclip className="w-6 h-6 text-primary" />
                            </div>
                            <div>
                                <p className="text-body-ui font-medium text-foreground">Clique para selecionar o arquivo</p>
                                <p className="text-metadata-ui text-muted-foreground mt-1">PDF, PNG, JPG ou DOCX até 25MB</p>
                            </div>
                            <input
                                type="file"
                                className="absolute inset-0 opacity-0 cursor-pointer"
                                onChange={(e) => onSelectFile(e.target.files?.[0] || null)}
                            />
                        </div>

                        {evidenceFile && (
                            <div className="space-y-3 animate-in fade-in slide-in-from-top-2">
                                {evidenceFile.type.startsWith('image/') && previewUrl && (
                                    <div className="relative aspect-video rounded-[var(--radius-panel)] overflow-hidden border border-border">
                                        <img src={previewUrl} alt="Preview" className="w-full h-full object-cover" />
                                    </div>
                                )}

                                <div className="p-3 bg-muted rounded-[var(--radius-panel)] flex items-center justify-between border border-border">
                                    <div className="flex items-center gap-2 flex-1 min-w-0">
                                        <FileText className="w-4 h-4 text-primary shrink-0" />
                                        <span className="text-metadata-ui font-semibold truncate text-foreground">{evidenceFile.name}</span>
                                    </div>
                                    <Button
                                        size="sm"
                                        className="bg-primary hover:bg-primary/90 text-white h-8 text-metadata-ui font-bold"
                                        onClick={(e) => {
                                            e.preventDefault();
                                            e.stopPropagation();
                                            onUpload();
                                        }}
                                        disabled={isUploading}
                                    >
                                        {isUploading ? (
                                            <Loader2 className="w-4 h-4 animate-spin" />
                                        ) : (
                                            <>
                                                <ArrowRight className="w-4 h-4 mr-1" />
                                                Confirmar Upload
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="bg-success-subtle dark:bg-success-subtle border border-success dark:border-success/50 rounded-[var(--radius-panel)] p-4 flex items-center gap-4">
                        <div className="w-10 h-10 bg-success-subtle dark:bg-success rounded-full flex items-center justify-center shrink-0">
                            <CheckCircle2 className="w-6 h-6 text-success-readable dark:text-success-readable" />
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-metadata-ui font-bold text-success-readable dark:text-success-readable truncate">{uploadedDoc.name}</p>
                            <p className="text-metadata-ui text-success-readable dark:text-success-readable ds-case-default font-semibold">{evidenceCategory.replace('_', ' ')}</p>
                        </div>
                        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={onClearUploaded}>
                            Trocar
                        </Button>
                    </div>
                )}
            </div>
        </div>
    );
}
