'use client';

import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ThemeInput, ThemeLabel } from '@/components/ui/theme/ThemeComponents';
import type { Lead, LeadConversionInput } from '@crm/back/contracts/lead';
import { convertLead } from '@/api-clients/leads';
import { Loader2, CheckCircle } from 'lucide-react';

interface LeadConversionModalProps {
    isOpen: boolean;
    onClose: () => void;
    onConverted?: () => void;
    lead: Lead;
}

export function LeadConversionModal({ isOpen, onClose, onConverted, lead }: LeadConversionModalProps) {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const attempt = useRef<{ payload: string; key: string } | null>(null);
    const [formData, setFormData] = useState<LeadConversionInput>({
        cnpj: lead.cnpj || '',
        ie: lead.ie || '',
        zip: lead.zip || '',
        street: lead.street || '',
        number: lead.number || '',
        complement: lead.complement || '',
        neighborhood: lead.neighborhood || '',
        city: lead.city || '',
        state: lead.state || ''
    });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const payload = JSON.stringify(formData);
            if (attempt.current?.payload !== payload) {
                attempt.current = { payload, key: crypto.randomUUID() };
            }
            await convertLead(lead.id, formData, attempt.current.key);
            onConverted?.();
            onClose();
        } catch (reason: unknown) {
            setError(reason instanceof Error && reason.message ? reason.message : 'Erro na conversão.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-2xl bg-card border-border text-foreground p-0 overflow-hidden max-h-[90vh] flex flex-col">
                <DialogHeader className="bg-success-subtle p-6 border-b border-border shrink-0">
                    <DialogTitle className="text-section-title font-semibold tracking-normal text-foreground flex gap-2 items-center">
                        <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                        Converter Lead
                    </DialogTitle>
                    <DialogDescription>Crie a Conta, o Contato e a Oportunidade deste lead.</DialogDescription>
                </DialogHeader>

                <div className="flex-1 overflow-y-auto p-6">
                    <form id="conversion-form" onSubmit={handleSubmit} className="space-y-6">
                        {error && (
                            <p role="alert" className="ds-type-body text-destructive-readable">
                                {error}
                            </p>
                        )}
                        {/* Company Data */}
                        <div className="space-y-4">
                            <h4 className="text-metadata-ui font-semibold text-success-readable dark:text-success-readable ds-case-default tracking-normal border-b border-border pb-2">
                                Dados Corporativos
                            </h4>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="col-span-2 space-y-1">
                                    <ThemeLabel htmlFor="conversion-company">Empresa</ThemeLabel>
                                    <ThemeInput id="conversion-company" value={lead.company} disabled className="text-muted-foreground" />
                                </div>
                                <div className="space-y-1">
                                    <ThemeLabel htmlFor="conversion-cnpj">CNPJ *</ThemeLabel>
                                    <ThemeInput id="conversion-cnpj"
                                        required
                                        value={formData.cnpj}
                                        onChange={e => setFormData({ ...formData, cnpj: e.target.value })}
                                        className="border-success/20 focus:border-success"
                                        placeholder="00.000.000/0000-00"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <ThemeLabel htmlFor="conversion-ie">IE</ThemeLabel>
                                    <ThemeInput id="conversion-ie"
                                        value={formData.ie ?? ''}
                                        onChange={e => setFormData({ ...formData, ie: e.target.value })}
                                        placeholder="Isento"
                                    />
                                </div>
                            </div>
                        </div>

                        {/* Address Data */}
                        <div className="space-y-4">
                            <h4 className="text-metadata-ui font-semibold text-success-readable dark:text-success-readable ds-case-default tracking-normal border-b border-border pb-2">
                                Endereço
                            </h4>
                            <div className="grid grid-cols-6 gap-4">
                                <div className="col-span-2 space-y-1">
                                    <ThemeLabel htmlFor="conversion-zip">CEP *</ThemeLabel>
                                    <ThemeInput id="conversion-zip"
                                        required
                                        value={formData.zip ?? ''}
                                        onChange={e => setFormData({ ...formData, zip: e.target.value })}
                                        placeholder="00000-000"
                                    />
                                </div>
                                <div className="col-span-4 space-y-1">
                                    <ThemeLabel htmlFor="conversion-city">Cidade *</ThemeLabel>
                                    <ThemeInput id="conversion-city"
                                        required
                                        value={formData.city ?? ''}
                                        onChange={e => setFormData({ ...formData, city: e.target.value })}
                                    />
                                </div>
                                <div className="col-span-4 space-y-1">
                                    <ThemeLabel htmlFor="conversion-street">Rua *</ThemeLabel>
                                    <ThemeInput id="conversion-street"
                                        required
                                        value={formData.street ?? ''}
                                        onChange={e => setFormData({ ...formData, street: e.target.value })}
                                    />
                                </div>
                                <div className="col-span-2 space-y-1">
                                    <ThemeLabel htmlFor="conversion-number">Número *</ThemeLabel>
                                    <ThemeInput id="conversion-number"
                                        required
                                        value={formData.number ?? ''}
                                        onChange={e => setFormData({ ...formData, number: e.target.value })}
                                    />
                                </div>
                                <div className="col-span-3 space-y-1">
                                    <ThemeLabel htmlFor="conversion-neighborhood">Bairro</ThemeLabel>
                                    <ThemeInput id="conversion-neighborhood"
                                        value={formData.neighborhood ?? ''}
                                        onChange={e => setFormData({ ...formData, neighborhood: e.target.value })}
                                    />
                                </div>
                                <div className="col-span-1 space-y-1">
                                    <ThemeLabel htmlFor="conversion-state">UF *</ThemeLabel>
                                    <ThemeInput id="conversion-state"
                                        required
                                        maxLength={2}
                                        value={formData.state ?? ''}
                                        onChange={e => setFormData({ ...formData, state: e.target.value.toUpperCase() })}
                                        className="ds-type-code"
                                    />
                                </div>
                            </div>
                        </div>
                    </form>
                </div>

                <DialogFooter className="border-t border-border p-6 bg-muted/30 shrink-0">
                    <Button variant="ghost" type="button" onClick={onClose} className="mr-2 text-muted-foreground hover:text-foreground hover:bg-muted">
                        Cancelar
                    </Button>
                    <Button type="submit" form="conversion-form" disabled={loading} className="bg-success hover:bg-success font-bold text-white">
                        {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle className="mr-2 h-4 w-4" />}
                        Concluir Conversão
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}

