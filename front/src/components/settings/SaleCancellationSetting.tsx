'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { setSaleCancellation } from '@/api-clients/settings';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';

/** FR-43 (D2): the Admin turns sale cancellation on or off. It starts off and saves on its own, apart from the Organization form. */
export function SaleCancellationSetting({ initialEnabled }: { initialEnabled: boolean }) {
    const [enabled, setEnabled] = useState(initialEnabled);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function change(next: boolean) {
        setSaving(true);
        setError(null);
        try {
            const organization = await setSaleCancellation(next);
            setEnabled(organization.allow_sale_cancellation);
            toast.success(organization.allow_sale_cancellation ? 'Cancelamento de venda ligado.' : 'Cancelamento de venda desligado.');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Não foi possível salvar a configuração.');
        } finally {
            setSaving(false);
        }
    }

    return <section aria-labelledby="sale-cancellation-title" className="space-y-3">
        <h3 id="sale-cancellation-title" className="text-body-ui font-semibold">Cancelamento de venda</h3>
        <div className="flex items-start gap-3">
            <Switch id="sale-cancellation-enabled" checked={enabled} disabled={saving} onCheckedChange={(next) => void change(next)} />
            <Label htmlFor="sale-cancellation-enabled" className="font-normal">
                Permitir que o Admin cancele venda ganha. Venda que o cliente já pagou, mesmo em parte, não pode ser cancelada.
            </Label>
        </div>
        {error && <p role="alert" className="text-metadata-ui text-destructive-readable">{error}</p>}
    </section>;
}
