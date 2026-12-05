'use client';

import React from 'react';
import { Calendar, AlertCircle, Globe } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getOrCreateRoom } from '@/api-clients/pipeline';
import type { Deal } from '@/types/deal';
import type { DealModalFormData } from './useDealModalController';

interface DealForecastFieldsProps {
    deal: Deal;
    formData: DealModalFormData;
    setFormData: React.Dispatch<React.SetStateAction<DealModalFormData>>;
    isEditing: boolean;
    onStartEditing: () => void;
}

export function DealForecastFields({
    deal,
    formData,
    setFormData,
    isEditing,
    onStartEditing,
}: DealForecastFieldsProps) {
    return (
        <>
            <div className="mt-4 border-t border-border pt-3">
                <div className="flex items-center justify-between gap-2">
                    <span className="ds-type-label text-muted-foreground">Probabilidade de fechamento</span>
                    <strong className="ds-type-body text-foreground">{formData.probability}%</strong>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${formData.probability}%` }} />
                </div>
                {isEditing && (
                    <input
                        type="range"
                        min="0"
                        max="100"
                        step="10"
                        className="mt-2 w-full accent-primary"
                        aria-label="Probabilidade de fechamento"
                        value={formData.probability}
                        onChange={(event) => setFormData({ ...formData, probability: Number(event.target.value) })}
                    />
                )}
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
                <div>
                    <p className="ds-type-label text-muted-foreground">Previsão de fechamento</p>
                    {isEditing ? (
                        <input
                            type="date"
                            aria-label="Previsão de fechamento"
                            className="ds-type-control mt-1 max-w-full rounded-[var(--radius-control)] border border-border bg-background p-2 text-foreground"
                            value={formData.expected_close_date || ''}
                            onChange={(event) => setFormData({ ...formData, expected_close_date: event.target.value })}
                        />
                    ) : (
                        <p className="ds-type-record text-foreground">
                            {deal.expected_close_date
                                ? deal.expected_close_date.split('T')[0].split('-').reverse().join('/')
                                : 'Não definida'}
                        </p>
                    )}
                </div>
                {!isEditing && (
                    <Button type="button" size="sm" variant="ghost" aria-label="Editar previsão de fechamento" onClick={onStartEditing}>
                        <Calendar className="h-4 w-4" />
                    </Button>
                )}
            </div>
        </>
    );
}

export function DealLostFeedbackSection({ deal }: { deal: Deal }) {
    if (deal.stage !== 'lost') return null;
    return (
        <section className="space-y-4">
            <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="h-4 w-4 text-destructive-readable fill-destructive-subtle" />
                <h4 className="ds-type-metadata-emphasis text-destructive-readable ds-case-default tracking-normal">Feedback de Perda</h4>
            </div>
            <div className="bg-surface-subtle p-4 rounded-[var(--radius-panel)] border border-border/40 transition-all hover:bg-surface-raised hover:border-primary/20 group">
                <p className="ds-type-metadata-emphasis text-muted-foreground ds-case-default tracking-normal mb-1 group-hover:text-primary transition-colors">Motivo Principal</p>
                <p className="text-body-ui font-bold text-destructive-readable">{deal.loss_reason || 'Não informado'}</p>
                {deal.lost_at && (
                    <p className="ds-type-metadata-emphasis text-destructive-readable/50 mt-1">
                        Registrado em: {new Date(deal.lost_at).toLocaleDateString('pt-BR')}
                    </p>
                )}
            </div>
        </section>
    );
}

export function DealPortalAndTags({ deal }: { deal: Deal }) {
    const handleCopyPortalLink = async () => {
        try {
            const result = await getOrCreateRoom(deal.id);
            if (result && 'room' in result && result.room) {
                const url = `${window.location.origin}/portal/${result.room.access_token}`;
                navigator.clipboard.writeText(url);
                toast.success('Link do Portal copiado!');
            } else if (result && 'error' in result) {
                toast.error(`Erro: ${result.error}`);
            } else {
                toast.error('Erro ao gerar link do portal.');
            }
        } catch {
            toast.error('Erro crítico ao gerar link do portal');
        }
    };

    return (
        <>
            <div className="absolute right-0 top-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                <Globe className="h-24 w-24 text-primary" />
            </div>
            <div className="relative z-10 space-y-4">
                <div>
                    <h3 className="text-body-ui font-bold text-foreground mb-1 flex items-center gap-2">
                        <Globe className="h-4 w-4 text-primary" />
                        Portal do Cliente
                    </h3>
                    <p className="ds-type-metadata text-muted-foreground">
                        Compartilhe este link seguro para acompanhamento da proposta e status.
                    </p>
                </div>
                <Button
                    size="sm"
                    variant="outline"
                    className="w-full bg-primary border-primary hover:bg-primary/90 text-white font-bold"
                    onClick={handleCopyPortalLink}
                >
                    Gerar &amp; Copiar Link
                </Button>
            </div>
        </>
    );
}

export function DealTagsSection({ tags }: { tags?: string[] }) {
    return (
        <section>
            <h4 className="ds-type-metadata-emphasis text-muted-foreground ds-case-default tracking-normal mb-4">Segmentação &amp; Tags</h4>
            <div className="flex flex-wrap gap-2">
                {(tags || []).map((tag) => (
                    <span key={tag} className="px-2.5 py-1 rounded-full bg-info-subtle ds-type-metadata-emphasis text-info border border-info/30 ds-case-default tracking-normal">
                        {tag}
                    </span>
                ))}
            </div>
        </section>
    );
}
