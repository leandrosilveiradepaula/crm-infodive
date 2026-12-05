'use client';

import React from 'react';
import { Wand2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { Deal } from '@/types/deal';
import type {
    SectionId,
    ProposalEditorState,
    EditableTexts,
    EditorConfig,
    BillingOverride,
    ObjectiveItem,
} from '@/hooks/useProposalEditorState';
import { ClientLogoUpload } from './ClientLogoUpload';
import type { EditorDistributor } from './proposalEditorTypes';

interface ProposalSectionEditorProps {
    sectionId: SectionId;
    state: ProposalEditorState;
    deal: Deal;
    distributors: EditorDistributor[];
    updateText: <K extends keyof EditableTexts>(key: K, value: EditableTexts[K]) => void;
    updateDifferential: (index: number, field: 'title' | 'description' | 'icon', value: string) => void;
    updateConfig: (updates: Partial<EditorConfig>) => void;
    updateBillingOverride: (distributorId: string, override: Partial<BillingOverride>) => void;
}

export function ProposalSectionEditor({
    sectionId,
    state,
    deal,
    distributors,
    updateText,
    updateDifferential,
    updateConfig,
    updateBillingOverride,
}: ProposalSectionEditorProps) {
    switch (sectionId) {
        case 'cover':
            return (
                <div className="space-y-4">
                    <FieldGroup label="Título da Proposta">
                        <Input
                            aria-label="Título da proposta"
                            value={state.editableTexts.proposalTitle}
                            onChange={(e) => updateText('proposalTitle', e.target.value)}
                            className="text-metadata-ui h-9"
                        />
                    </FieldGroup>
                    <FieldGroup label="Logo do Cliente">
                        <ClientLogoUpload
                            currentLogo={state.config.clientLogo}
                            onLogoChange={(logo) => updateConfig({ clientLogo: logo })}
                        />
                    </FieldGroup>
                </div>
            );

        case 'confidentiality':
            return (
                <FieldGroup label="Texto de Confidencialidade">
                    <textarea
                        aria-label="Texto de confidencialidade"
                        value={state.editableTexts.confidentialityText}
                        onChange={(e) => updateText('confidentialityText', e.target.value)}
                        rows={8}
                        className="w-full p-3 rounded-[var(--radius-control)] bg-muted/30 border border-border text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 ds-type-control"
                    />
                </FieldGroup>
            );

        case 'overview': {
            const objectives = (state.objectives || []) as ObjectiveItem[];
            return (
                <div className="space-y-4">
                    {state.aiSummary ? (
                        <FieldGroup label="Resumo do Projeto (IA)">
                            <p className="text-metadata-ui text-muted-foreground leading-relaxed bg-muted/30 rounded-[var(--radius-control)] p-3 border border-border">
                                {state.aiSummary.substring(0, 300)}...
                            </p>
                        </FieldGroup>
                    ) : (
                        <div className="text-center py-6 bg-muted/20 rounded-[var(--radius-control)] border border-dashed border-border">
                            <Wand2 className="w-6 h-6 mx-auto mb-2 text-muted-foreground/50" />
                            <p className="text-metadata-ui text-muted-foreground">
                                Clique em &ldquo;Gerar com IA&rdquo; no header para criar o resumo
                            </p>
                        </div>
                    )}
                    {objectives.length > 0 && (
                        <FieldGroup label={`Objetivos (${objectives.length})`}>
                            <div className="space-y-2">
                                {objectives.map((obj, i) => (
                                    <div key={i} className="text-metadata-ui p-2 bg-muted/20 rounded-[var(--radius-control)] border border-border">
                                        <p className="font-bold text-foreground">{obj.title}</p>
                                        <p className="text-muted-foreground mt-0.5 text-metadata-ui">{obj.description?.substring(0, 100)}</p>
                                    </div>
                                ))}
                            </div>
                        </FieldGroup>
                    )}
                </div>
            );
        }

        case 'differentials':
            return (
                <div className="space-y-3">
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal">Diferenciais</p>
                    {state.editableTexts.differentials.map((diff, i) => (
                        <div key={i} className="p-3 bg-muted/20 rounded-[var(--radius-control)] border border-border space-y-2">
                            <Input
                                value={diff.title}
                                onChange={(e) => updateDifferential(i, 'title', e.target.value)}
                                className="text-metadata-ui h-8 font-bold"
                                placeholder="Título"
                            />
                            <textarea
                                value={diff.description}
                                onChange={(e) => updateDifferential(i, 'description', e.target.value)}
                                rows={2}
                                className="w-full p-2 rounded-[var(--radius-control)] bg-background border border-border text-foreground resize-none focus:outline-none focus:ring-1 focus:ring-primary/20 ds-type-control"
                                placeholder="Descrição"
                            />
                        </div>
                    ))}
                </div>
            );

        case 'custom_notes':
            return (
                <div className="space-y-4">
                    <FieldGroup label="Título da Página">
                        <Input
                            value={state.editableTexts.customNotesTitle}
                            onChange={(e) => updateText('customNotesTitle', e.target.value)}
                            className="text-metadata-ui h-9"
                            placeholder="Ex: Notas Complementares"
                        />
                    </FieldGroup>
                    <FieldGroup label="Conteúdo Livre">
                        <textarea
                            value={state.editableTexts.customNotesContent}
                            onChange={(e) => updateText('customNotesContent', e.target.value)}
                            rows={15}
                            className="w-full p-3 rounded-[var(--radius-control)] bg-muted/30 border border-border text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 ds-type-control"
                            placeholder="Use este espaço para incluir detalhes do escopo, termos adicionais, ou referências não convencionais..."
                        />
                    </FieldGroup>
                </div>
            );

        case 'investment':
            return (
                <div className="space-y-4">
                    <FieldGroup label="Validade Estudo de Preços">
                        <Input
                            value={state.editableTexts.priceStudyValidity}
                            onChange={(e) => updateText('priceStudyValidity', e.target.value)}
                            className="text-metadata-ui h-9"
                            placeholder="DD/MM/AAAA"
                        />
                    </FieldGroup>
                    <FieldGroup label="Observações">
                        <textarea
                            value={state.editableTexts.generalNotes}
                            onChange={(e) => updateText('generalNotes', e.target.value)}
                            rows={3}
                            className="w-full p-2.5 rounded-[var(--radius-control)] bg-muted/30 border border-border text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 ds-type-control"
                            placeholder="Notas adicionais..."
                        />
                    </FieldGroup>

                    {state.config.showBillingInfo && (() => {
                        const products = deal.deal_products || [];
                        const usedDistIds = [...new Set(products.map((p) => p.distributor_id).filter(Boolean))];
                        const relevantDists = distributors.filter((d) => usedDistIds.includes(d.id));
                        if (relevantDists.length === 0) return null;
                        return relevantDists.map((dist) => {
                            const override = state.config.billingOverrides[dist.id] || {
                                selectedCnpj: dist.cnpj || '',
                                selectedBranchName: dist.name,
                                paymentTerms: dist.payment_terms || '',
                            };
                            const cnpjOptions = [
                                { label: `${dist.name} (Matriz)`, cnpj: dist.cnpj || '', branchName: dist.name },
                                ...(dist.account_branches || [])
                                    .filter((b): b is { id: string; name: string; cnpj: string } => Boolean(b.cnpj))
                                    .map((b) => ({ label: b.name, cnpj: b.cnpj, branchName: b.name })),
                            ];
                            return (
                                <div key={dist.id} className="p-3 rounded-[var(--radius-control)] bg-muted/20 border border-border space-y-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-1 h-5 bg-primary rounded-full" />
                                        <p className="text-metadata-ui font-bold text-foreground truncate">{dist.name}</p>
                                    </div>
                                    <NativeSelect
                                        value={override.selectedCnpj}
                                        onChange={(e) => {
                                            const opt = cnpjOptions.find((o) => o.cnpj === e.target.value);
                                            const defaultTerms = dist.payment_terms || '';
                                            updateBillingOverride(dist.id, {
                                                selectedCnpj: e.target.value,
                                                selectedBranchName: opt?.branchName || dist.name,
                                                paymentTerms: override.paymentTerms || defaultTerms,
                                            });
                                        }}
                                        className="w-full p-2 rounded-[var(--radius-control)] bg-background border border-border text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 ds-type-control"
                                    >
                                        {cnpjOptions.map((opt, i) => (
                                            <option key={i} value={opt.cnpj}>{opt.label} — {opt.cnpj}</option>
                                        ))}
                                    </NativeSelect>
                                    <textarea
                                        rows={3}
                                        value={override.paymentTerms}
                                        onChange={(e) => updateBillingOverride(dist.id, { paymentTerms: e.target.value })}
                                        className="w-full p-2 rounded-[var(--radius-control)] bg-background border border-border text-foreground resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 ds-type-control"
                                        placeholder="Condições de pagamento (separe com ; para bullets)"
                                    />
                                </div>
                            );
                        });
                    })()}
                </div>
            );

        default:
            return (
                <div className="text-center py-10 text-muted-foreground">
                    <p className="text-metadata-ui">Esta seção não possui propriedades editáveis</p>
                </div>
            );
    }
}

function FieldGroup({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <label className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5 block">
                {label}
            </label>
            {children}
        </div>
    );
}
