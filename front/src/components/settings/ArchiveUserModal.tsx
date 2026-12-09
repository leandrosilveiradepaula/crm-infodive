'use client';

import { useId, useState } from 'react';
import type { TeamMember } from '@crm/back/contracts/team';
import { archiveTeamMember } from '@/api-clients/team';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';

export function ArchiveUserModal({ user, otherUsers, onClose, onSuccess, onReturnFocus }: {
    user: TeamMember;
    otherUsers: TeamMember[];
    onClose: () => void;
    onReturnFocus?: () => void;
    onSuccess: () => Promise<void>;
}) {
    const id = useId();
    const [heirId, setHeirId] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const eligibleHeirs = otherUsers.filter((member) => member.id !== user.id && member.canReceivePortfolio);
    async function archive() {
        setSaving(true); setError(null);
        try { await archiveTeamMember({ id: user.id, heirId }); await onSuccess(); onClose(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível arquivar o usuário.'); }
        finally { setSaving(false); }
    }
    return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}><DialogContent showCloseButton={false} onCloseAutoFocus={(event) => { if (onReturnFocus) { event.preventDefault(); onReturnFocus(); } }}>
        <DialogHeader><DialogTitle>Arquivar {user.name}</DialogTitle><DialogDescription>O acesso será encerrado. Escolha quem herdará os Leads e as Oportunidades abertos.</DialogDescription></DialogHeader>
        <p className="ds-type-body text-muted-foreground">Oportunidades ganhas e Comissões pendentes mantêm seu beneficiário.</p>
        {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
        <div className="space-y-1"><Label htmlFor={id}>Herdeiro da carteira</Label><NativeSelect id={id} className="ds-type-control w-full rounded-[var(--radius-control)] border border-input bg-surface-raised p-2" value={heirId} onChange={(event) => setHeirId(event.target.value)} required>
            <option value="">Selecione um herdeiro</option>{eligibleHeirs.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
        </NativeSelect>{eligibleHeirs.length === 0 && <p className="ds-type-metadata text-muted-foreground">Não há outro usuário ativo elegível para receber a carteira.</p>}</div>
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button><Button type="button" variant="destructive" disabled={!heirId || saving} onClick={archive}>{saving ? 'Arquivando...' : 'Confirmar arquivamento'}</Button></div>
    </DialogContent></Dialog>;
}
