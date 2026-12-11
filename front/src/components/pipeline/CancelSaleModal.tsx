'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

const REASON_LIMIT = 500;

interface CancelSaleModalProps {
    title: string;
    busy?: boolean;
    error?: string;
    onClose: () => void;
    onConfirm: (reason: string) => void;
}

/** FR-43 (D2): cancelling a won sale asks for a reason. The server refuses a sale the customer has paid. */
export function CancelSaleModal({ title, busy = false, error, onClose, onConfirm }: CancelSaleModalProps) {
    const [reason, setReason] = useState('');
    const trimmed = reason.trim();

    return <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="absolute inset-0 ds-overlay-backdrop backdrop-blur-sm" onClick={busy ? undefined : onClose} />
        <div role="dialog" aria-modal="true" aria-label="Cancelar venda" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}
            className="relative w-full max-w-md bg-card rounded-[var(--radius-panel)] p-6 shadow-overlay-ui space-y-4">
            <div className="flex items-start justify-between gap-3">
                <h3 className="ds-type-section-title tracking-normal text-foreground">Cancelar venda</h3>
                <button type="button" aria-label="Fechar cancelamento da venda" disabled={busy} onClick={onClose} className="text-muted-foreground hover:text-foreground">
                    <X className="h-5 w-5" aria-hidden="true" />
                </button>
            </div>
            <p className="ds-type-body text-muted-foreground">
                A venda <span className="text-foreground">{title}</span> sai de Painel, Metas e Comissão. Nada é apagado.
            </p>
            <div className="space-y-2">
                <label htmlFor="cancel-sale-reason" className="ds-type-metadata-emphasis text-muted-foreground">Motivo do cancelamento</label>
                <Textarea id="cancel-sale-reason" maxLength={REASON_LIMIT} value={reason} onChange={(e) => setReason(e.target.value)}
                    placeholder="Por exemplo: marcada como ganha por engano." />
            </div>
            {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
            <div className="flex justify-end gap-3">
                <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Voltar</Button>
                <Button type="button" variant="destructive" disabled={!trimmed || busy} onClick={() => onConfirm(trimmed)}>
                    {busy ? 'Cancelando...' : 'Cancelar venda'}
                </Button>
            </div>
        </div>
    </div>;
}
