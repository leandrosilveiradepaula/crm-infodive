'use client';

import { useId, useState } from 'react';
import { ingramBillingSchema } from '@crm/back/contracts/order';
import { downloadIngramOrder } from '@/api-clients/sales';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';

export function IngramOrderDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
    const id = useId();
    const [billing, setBilling] = useState('');
    const [busy, setBusy] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);

    const submit = async (event: React.FormEvent) => {
        event.preventDefault();
        const selection = ingramBillingSchema.safeParse(billing);
        if (!selection.success) return;
        setBusy(true);
        setFailure(null);
        try {
            await downloadIngramOrder(orderId, selection.data);
            onClose();
        } catch (error) {
            setFailure(error instanceof Error ? error.message : 'Não foi possível baixar o formulário Ingram.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
            <DialogContent>
                <form onSubmit={submit} className="space-y-4">
                    <DialogHeader>
                        <DialogTitle>Baixar formulário Ingram</DialogTitle>
                        <DialogDescription>Selecione como a Ingram vai faturar este pedido.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-2">
                        <Label htmlFor={id}>Faturamento Ingram</Label>
                        <NativeSelect id={id} className="ds-type-control w-full" value={billing} required disabled={busy} onChange={event => setBilling(event.target.value)}>
                            <option value="">Selecione</option>
                            <option value="revenda">Revenda</option>
                            <option value="usuario_final">Usuário Final</option>
                        </NativeSelect>
                    </div>
                    {failure && <p role="alert" className="text-body-ui text-destructive-readable">{failure}</p>}
                    <DialogFooter>
                        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancelar</Button>
                        <Button type="submit" disabled={!billing || busy}>{busy ? 'Baixando...' : 'Baixar Excel'}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
}
