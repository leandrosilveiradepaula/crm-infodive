'use client';

import { useId, useState, type FormEvent } from 'react';
import type { TeamMember, TeamMemberFields } from '@crm/back/contracts/team';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';

export function TeamMemberDialog({ member, onClose, onSave, onReturnFocus }: {
    member: TeamMember | null;
    onClose: () => void;
    onReturnFocus?: () => void;
    onSave: (fields: TeamMemberFields) => Promise<void>;
}) {
    const id = useId();
    const [name, setName] = useState(member?.name ?? '');
    const [email, setEmail] = useState(member?.email ?? '');
    const [role, setRole] = useState<TeamMemberFields['role']>(member?.role ?? 'vendedor');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault(); setSaving(true); setError(null);
        try { await onSave({ name, email, role }); onClose(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'Não foi possível salvar o usuário.'); }
        finally { setSaving(false); }
    }

    return <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}><DialogContent showCloseButton={false} onCloseAutoFocus={(event) => { if (onReturnFocus) { event.preventDefault(); onReturnFocus(); } }}>
        <DialogHeader><DialogTitle>{member ? 'Editar usuário' : 'Cadastrar usuário'}</DialogTitle>
            <DialogDescription>O acesso é vinculado no primeiro login com a conta Microsoft cadastrada.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-4">
            {error && <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>}
            <div className="space-y-1"><Label htmlFor={id + '-name'}>Nome completo</Label><Input id={id + '-name'} value={name} onChange={(event) => setName(event.target.value)} required maxLength={160} autoComplete="name" /></div>
            <div className="space-y-1"><Label htmlFor={id + '-email'}>E-mail Microsoft</Label><Input id={id + '-email'} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} autoComplete="email" /></div>
            <div className="space-y-1"><Label htmlFor={id + '-role'}>Papel</Label><NativeSelect id={id + '-role'} className="ds-type-control w-full rounded-[var(--radius-control)] border border-input bg-surface-raised p-2" value={role} onChange={(event) => setRole(event.target.value as TeamMemberFields['role'])}>
                <option value="admin">Administrador</option><option value="vendedor">Vendedor</option><option value="operacoes">Operações</option>
            </NativeSelect></div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" disabled={saving} onClick={onClose}>Cancelar</Button><Button type="submit" disabled={saving}>{saving ? 'Salvando...' : member ? 'Salvar alterações' : 'Cadastrar usuário'}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
