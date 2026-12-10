'use client';

import { useState, useEffect, useId } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { FormDialogContent, FormDialogHeader, FormDialogForm, FormDialogFields, FormDialogFooter } from '@/components/layout/FormDialogComposition';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ThemeInput, ThemeLabel } from '@/components/ui/theme/ThemeComponents';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Loader2, User, Mail, Linkedin, Phone } from 'lucide-react';
import { createContact, getAccountsForSelect, updateContact } from '@/api-clients/contacts';
import { toast } from 'sonner';
import { type Account } from '@crm/back/contracts/account';
import { type Contact } from '@crm/back/contracts/contact';

interface ContactFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess?: () => void;
    contact?: Contact;
}

export function ContactFormModal({ isOpen, onClose, contact, onSuccess }: ContactFormModalProps) {
    const [loading, setLoading] = useState(false);
    const formId = useId();
    useDialogBackgroundInert(isOpen);
    const [accounts, setAccounts] = useState<Array<Pick<Account, 'id' | 'name'>>>([]);

    // In strict mode or complex apps, careful with controlled inputs initialized to undefined
    const [formData, setFormData] = useState<Partial<Contact>>({
        name: '',
        email: '',
        mobile_phone: '',
        landline_phone: '',
        role: '',
        linkedin: '',
        account_id: '',
        is_primary: false
    });

    useEffect(() => {
        if (contact) {
            setFormData({
                name: contact.name,
                email: contact.email,
                mobile_phone: contact.mobile_phone || '',
                landline_phone: contact.landline_phone || '',
                role: contact.role || '',
                linkedin: contact.linkedin || '',
                account_id: contact.account_id || '',
                is_primary: contact.is_primary
            });
        } else {
            setFormData({
                name: '',
                email: '',
                mobile_phone: '',
                landline_phone: '',
                role: '',
                linkedin: '',
                account_id: '',
                is_primary: false
            });
        }
    }, [contact, isOpen]);

    useEffect(() => {
        if (isOpen) {
            // Contatos permanece no Supabase até a 5.2; seus seletores usam IDs do mesmo banco.
            getAccountsForSelect().then(setAccounts).catch(() => toast.error('Erro ao carregar clientes.'));
        }
    }, [isOpen]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);

        try {
            if (contact) {
                await updateContact(contact.id, formData);
            } else {
                const result = await createContact(formData);
                if (!result.success) {
                    toast.error(result.error);
                    setLoading(false);
                    return;
                }
            }
            if (onSuccess) onSuccess();
            onClose();
        } catch (error: unknown) {
            // Show specific error message from backend if available
            toast.error(error instanceof Error && error.message ? error.message : 'Erro ao salvar contato.');
        } finally {
            setLoading(false);
        }
    };



    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <FormDialogContent width="regular">
                <FormDialogHeader
                    title={contact ? 'Editar Contato' : 'Novo Contato'}
                    description="Gerencie as informações do seu contato"
                />

                <FormDialogForm onSubmit={handleSubmit}>
                    <FormDialogFields layout="two-column">
                    <div className="col-span-2 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-account`}>Empresa *</ThemeLabel>
                        <Select
                            value={formData.account_id}
                            onValueChange={(val) => setFormData(prev => ({ ...prev, account_id: val }))}
                            required
                        >
                            <SelectTrigger id={`${formId}-account`} aria-label="Empresa" className="w-full h-[var(--ds-control-height-default)]">
                                <SelectValue placeholder="Selecione uma empresa..." />
                            </SelectTrigger>
                            <SelectContent className="bg-popover border-border text-popover-foreground">
                                {accounts.map(acc => (
                                    <SelectItem key={acc.id} value={acc.id}>{acc.name}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="col-span-2 md:col-span-1 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-name`}>Nome Completo *</ThemeLabel>
                        <div className="relative">
                            <ThemeInput id={`${formId}-name`}
                                required
                                value={formData.name}
                                onChange={e => setFormData({ ...formData, name: e.target.value })}
                                className="pl-10"
                            />
                            <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="col-span-2 md:col-span-1 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-role`}>Cargo</ThemeLabel>
                        <ThemeInput id={`${formId}-role`}
                            value={formData.role}
                            onChange={e => setFormData({ ...formData, role: e.target.value })}
                        />
                    </div>

                    <div className="col-span-2 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-email`}>Email *</ThemeLabel>
                        <div className="relative">
                            <ThemeInput id={`${formId}-email`}
                                required
                                type="email"
                                value={formData.email}
                                onChange={e => setFormData({ ...formData, email: e.target.value })}
                                className="pl-10"
                            />
                            <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="col-span-2 md:col-span-1 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-linkedin`}>LinkedIn</ThemeLabel>
                        <div className="relative">
                            <ThemeInput id={`${formId}-linkedin`}
                                value={formData.linkedin}
                                onChange={e => setFormData({ ...formData, linkedin: e.target.value })}
                                placeholder="https://linkedin.com/in/perfil"
                                className="pl-10"
                            />
                            <Linkedin className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="col-span-2 md:col-span-1 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-mobile`}>Celular</ThemeLabel>
                        <div className="relative">
                            <ThemeInput id={`${formId}-mobile`}
                                value={formData.mobile_phone}
                                onChange={e => setFormData({ ...formData, mobile_phone: e.target.value })}
                                className="pl-10"
                            />
                            <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                    </div>

                    <div className="col-span-2 md:col-span-1 space-y-1">
                        <ThemeLabel htmlFor={`${formId}-landline`}>Telefone Fixo</ThemeLabel>
                        <ThemeInput id={`${formId}-landline`}
                            value={formData.landline_phone}
                            onChange={e => setFormData({ ...formData, landline_phone: e.target.value })}
                        />
                    </div>

                    <div className="col-span-2 flex items-center space-x-2 pt-2">
                        <Checkbox
                            id="is_primary"
                            checked={formData.is_primary}
                            onCheckedChange={(checked) => setFormData(prev => ({ ...prev, is_primary: checked === true }))}
                            className="border-muted-foreground/30 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
                        />
                        <label
                            htmlFor="is_primary"
                            className="text-metadata-ui font-bold ds-case-default tracking-normal leading-normal peer-disabled:cursor-not-allowed peer-disabled:opacity-70 text-muted-foreground"
                        >
                            Contato Principal
                        </label>
                    </div>

                    </FormDialogFields>
                    <FormDialogFooter>
                        <Button variant="ghost" type="button" size="lg" onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading} size="lg" className="w-full sm:w-auto">
                            {loading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <User className="h-4 w-4" aria-hidden="true" />
                            )}
                            {contact ? 'Salvar Alterações' : 'Cadastrar Contato'}
                        </Button>
                    </FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog>
    );
}

