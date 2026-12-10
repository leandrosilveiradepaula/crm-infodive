'use client';

import { useId, useRef, useState } from 'react';
import type { Contact, ContactCreateInput } from '@crm/back/contracts/contact';
import { createContact, updateContact } from '@/api-clients/contacts';
import { Dialog } from '@/components/ui/dialog';
import { FormDialogContent, FormDialogHeader, FormDialogForm, FormDialogFields, FormDialogFooter } from '@/components/layout/FormDialogComposition';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { ThemeInput, ThemeLabel } from '@/components/ui/theme/ThemeComponents';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';

interface ContactFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess?: () => void;
    contact?: Contact;
    account: { id: string; name: string };
}

export function ContactFormModal({ isOpen, onClose, onSuccess, contact, account }: ContactFormModalProps) {
    const formId = useId();
    useDialogBackgroundInert(isOpen);
    const pending = useRef(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const empty = (): ContactCreateInput => ({ account_id: account.id, name: '', email: '', mobile_phone: '', landline_phone: '', role: '', linkedin: '', is_primary: false });
    const fromContact = (): ContactCreateInput => contact ? ({ ...empty(), name: contact.name, email: contact.email,
        mobile_phone: contact.mobile_phone ?? '', landline_phone: contact.landline_phone ?? '', role: contact.role ?? '',
        linkedin: contact.linkedin ?? '', is_primary: contact.is_primary }) : empty();
    const [form, setForm] = useState<ContactCreateInput>(fromContact);
    const key = `${isOpen}:${account.id}:${contact?.id ?? 'new'}:${contact?.revision ?? ''}`;
    const [syncedKey, setSyncedKey] = useState(key);
    if (key !== syncedKey) { setSyncedKey(key); setForm(fromContact()); setError(null); }

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (pending.current) return;
        pending.current = true; setLoading(true); setError(null);
        try {
            const input = { ...form, account_id: account.id, email: form.email.trim().toLowerCase() };
            if (contact) await updateContact({ ...input, id: contact.id, revision: contact.revision ?? 0 });
            else await createContact(input);
            onSuccess?.(); onClose();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'Não foi possível salvar o contato.');
        } finally { pending.current = false; setLoading(false); }
    }

    const fields = [
        ['name', 'Nome Completo', 'text'], ['email', 'Email', 'email'], ['role', 'Cargo', 'text'],
        ['mobile_phone', 'Celular', 'tel'], ['landline_phone', 'Telefone Fixo', 'tel'], ['linkedin', 'LinkedIn', 'text'],
    ] as const;
    return <Dialog open={isOpen} onOpenChange={open => { if (!open && !pending.current) onClose(); }}>
        <FormDialogContent width="regular">
            <FormDialogHeader title={contact ? 'Editar Contato' : 'Novo Contato'} description={`Conta: ${account.name}`} />
            <FormDialogForm onSubmit={submit}>
                <FormDialogFields layout="two-column">
                    {error && <p role="alert" className="col-span-2 text-body-ui text-destructive-readable">{error}</p>}
                    {fields.map(([field, label, type]) => <div key={field} className="space-y-1">
                        <ThemeLabel htmlFor={`${formId}-${field}`}>{label}{field === 'name' ? ' *' : ''}</ThemeLabel>
                        <ThemeInput id={`${formId}-${field}`} type={type} required={field === 'name'} value={form[field]}
                            disabled={loading} onChange={event => setForm(previous => ({ ...previous, [field]: event.target.value }))} />
                    </div>)}
                    <div className="col-span-2 flex items-center gap-2">
                        <Checkbox id={`${formId}-primary`} checked={form.is_primary} disabled={loading}
                            onCheckedChange={checked => setForm(previous => ({ ...previous, is_primary: checked === true }))} />
                        <ThemeLabel htmlFor={`${formId}-primary`}>Contato Principal</ThemeLabel>
                    </div>
                </FormDialogFields>
                <FormDialogFooter>
                    <Button type="button" variant="ghost" disabled={loading} onClick={onClose}>Cancelar</Button>
                    <Button type="submit" disabled={loading}>{loading ? 'Salvando…' : contact ? 'Salvar Alterações' : 'Cadastrar Contato'}</Button>
                </FormDialogFooter>
            </FormDialogForm>
        </FormDialogContent>
    </Dialog>;
}
