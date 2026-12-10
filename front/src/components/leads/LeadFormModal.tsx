'use client';

import { useState, useEffect, useId } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { FormDialogContent, FormDialogHeader, FormDialogForm, FormDialogFields, FormDialogFooter } from '@/components/layout/FormDialogComposition';
import { Button } from '@/components/ui/button';
import { User, Mail, Phone, Building, Loader2 } from 'lucide-react';
import type { EditableLeadStatus, Lead } from '@crm/back/contracts/lead';
import { ThemeInput, ThemeLabel, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { createLead, updateLead } from '@/api-clients/leads';

interface LeadFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSaved?: (lead: Lead, isEdit: boolean) => void;
    lead?: Lead;
}

interface LeadFormState {
    company: string;
    contact_name: string;
    email: string;
    phone: string;
    interest: string;
    status: EditableLeadStatus;
}

function initialFormState(lead?: Lead): LeadFormState {
    if (!lead) {
        return { company: '', contact_name: '', email: '', phone: '', interest: '', status: 'Novo' };
    }
    const status: EditableLeadStatus = lead.status === 'Convertido' ? 'Qualificado' : lead.status;
    return {
        company: lead.company,
        contact_name: lead.contact_name,
        email: lead.email,
        phone: lead.phone || '',
        interest: lead.interest || '',
        status,
    };
}

export function LeadFormModal({ isOpen, onClose, onSaved, lead }: LeadFormModalProps) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const formId = useId();
    useDialogBackgroundInert(isOpen);

    const [formData, setFormData] = useState<LeadFormState>(() => initialFormState(lead));

    useEffect(() => {
        setFormData(initialFormState(lead));
        setError(null);
    }, [lead, isOpen]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        const payload = {
            company: formData.company,
            contact_name: formData.contact_name,
            email: formData.email,
            phone: formData.phone,
            interest: formData.interest,
            status: formData.status,
        };

        try {
            const saved = lead
                ? await updateLead(lead.id, payload)
                : await createLead(payload);
            onSaved?.(saved, Boolean(lead));
            onClose();
        } catch (reason: unknown) {
            setError(reason instanceof Error && reason.message ? reason.message : 'Não foi possível salvar o lead.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !loading) onClose(); }}>
            <FormDialogContent width="compact">
                <FormDialogHeader
                    title={lead ? 'Editar Lead' : 'Novo Lead'}
                    description="Gerencie as informações do seu potencial cliente"
                />

                <FormDialogForm onSubmit={handleSubmit}>
                    {error && (
                        <p role="alert" className="ds-type-body text-destructive-readable">
                            {error}
                        </p>
                    )}
                    <FormDialogFields layout="two-column">
                        <div className="col-span-2 space-y-1">
                            <ThemeLabel htmlFor={`${formId}-company`}>Empresa *</ThemeLabel>
                            <div className="relative">
                                <Building className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                                <ThemeInput id={`${formId}-company`}
                                    required
                                    value={formData.company}
                                    onChange={e => setFormData({ ...formData, company: e.target.value })}
                                    className="pl-10"
                                    placeholder="Nome da empresa"
                                />
                            </div>
                        </div>

                        <div className="col-span-2 space-y-1">
                            <ThemeLabel htmlFor={`${formId}-contact`}>Nome do Contato *</ThemeLabel>
                            <div className="relative">
                                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                                <ThemeInput id={`${formId}-contact`}
                                    required
                                    value={formData.contact_name}
                                    onChange={e => setFormData({ ...formData, contact_name: e.target.value })}
                                    className="pl-10"
                                    placeholder="Nome completo"
                                />
                            </div>
                        </div>

                        <div className="col-span-2 md:col-span-1 space-y-1">
                            <ThemeLabel htmlFor={`${formId}-email`}>Email *</ThemeLabel>
                            <div className="relative">
                                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                                <ThemeInput id={`${formId}-email`}
                                    required
                                    type="email"
                                    value={formData.email}
                                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    className="pl-10"
                                    placeholder="email@empresa.com"
                                />
                            </div>
                        </div>

                        <div className="col-span-2 md:col-span-1 space-y-1">
                            <ThemeLabel htmlFor={`${formId}-phone`}>Telefone</ThemeLabel>
                            <div className="relative">
                                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                                <ThemeInput id={`${formId}-phone`}
                                    value={formData.phone}
                                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                                    className="pl-10"
                                    placeholder="(00) 00000-0000"
                                />
                            </div>
                        </div>

                        <div className="col-span-2 space-y-1">
                            <ThemeLabel htmlFor={`${formId}-interest`}>Interesse Principal</ThemeLabel>
                            <ThemeSelect id={`${formId}-interest`}
                                value={formData.interest}
                                onChange={(e) => setFormData({ ...formData, interest: e.target.value })}
                            >
                                <option value="" className="bg-popover text-popover-foreground">Selecione...</option>
                                <option value="Servidores IBM Power" className="bg-popover text-popover-foreground">Servidores IBM Power</option>
                                <option value="Storage IBM FlashSystem" className="bg-popover text-popover-foreground">Storage IBM FlashSystem</option>
                                <option value="Lenovo ThinkPad" className="bg-popover text-popover-foreground">Lenovo ThinkPad</option>
                                <option value="Lenovo Servers (ThinkSystem)" className="bg-popover text-popover-foreground">Lenovo Servers (ThinkSystem)</option>
                                <option value="Serviços Gerenciados" className="bg-popover text-popover-foreground">Serviços Gerenciados</option>
                            </ThemeSelect>
                        </div>

                        {lead && (
                            <div className="col-span-2 space-y-1">
                                <ThemeLabel htmlFor={`${formId}-status`}>Status</ThemeLabel>
                                <ThemeSelect id={`${formId}-status`}
                                    value={formData.status}
                                    onChange={(e) => setFormData({ ...formData, status: e.target.value as EditableLeadStatus })}
                                >
                                    <option value="Novo" className="bg-popover text-popover-foreground">Novo</option>
                                    <option value="Qualificado" className="bg-popover text-popover-foreground">Qualificado</option>
                                    <option value="Perdido" className="bg-popover text-popover-foreground">Perdido</option>
                                </ThemeSelect>
                            </div>
                        )}
                    </FormDialogFields>
                    <FormDialogFooter>
                        <Button variant="ghost" type="button" size="lg" disabled={loading} onClick={onClose}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading} size="lg" className="w-full sm:w-auto">
                            {loading ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <User className="h-4 w-4" aria-hidden="true" />
                            )}
                            {lead ? 'Salvar Alterações' : 'Cadastrar Lead'}
                        </Button>
                    </FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog>
    );
}
