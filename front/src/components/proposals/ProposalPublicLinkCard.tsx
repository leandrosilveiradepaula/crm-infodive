'use client';

import React, { useState } from 'react';
import { Link2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { createProposalLink } from '@/api-clients/public-proposal';

/** Creates a public link for a released Proposal and copies it. */
export function ProposalPublicLinkCard({ proposalId }: { proposalId: string }) {
    const [deliveryForecast, setDeliveryForecast] = useState('');
    const [url, setUrl] = useState('');
    const [creating, setCreating] = useState(false);

    const copyLink = async () => {
        setCreating(true);
        try {
            const link = await createProposalLink(proposalId, { delivery_forecast: deliveryForecast || null });
            const created = `${window.location.origin}/proposals/public/${link.token}`;
            setUrl(created);
            try {
                await navigator.clipboard.writeText(created);
                toast.success('Link copiado. Ele vale por 30 dias.');
            } catch {
                toast.info('Copie o link no campo abaixo. Ele vale por 30 dias.');
            }
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Não foi possível gerar o link.');
        } finally {
            setCreating(false);
        }
    };

    return (
        <div className="space-y-3 border-t border-border pt-4 mt-4">
            <div className="flex flex-col md:flex-row md:items-end gap-2">
                <div className="flex-1 space-y-1">
                    <Label htmlFor="delivery-forecast">Previsão de entrega (opcional)</Label>
                    <Input id="delivery-forecast" type="date" value={deliveryForecast} onChange={(event) => setDeliveryForecast(event.target.value)} />
                </div>
                <Button type="button" variant="outline" onClick={copyLink} disabled={creating}>
                    {creating ? <Loader2 aria-hidden="true" className="w-4 h-4 mr-2 animate-spin" /> : <Link2 aria-hidden="true" className="w-4 h-4 mr-2" />}
                    Copiar link
                </Button>
            </div>
            {url && <Input readOnly aria-label="Link público da proposta" value={url} onFocus={(event) => event.target.select()} />}
        </div>
    );
}
