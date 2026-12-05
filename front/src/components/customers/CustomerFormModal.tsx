'use client';

import { useId } from 'react';
import { CreditCard, Loader2, Plus, Search, Sparkles, X } from 'lucide-react';

import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ThemeInput, ThemeLabel, ThemeSectionHeader } from '@/components/ui/theme/ThemeComponents';

import { CompanyParserModal } from './CompanyParserModal';
import { CustomerContactsSection } from './CustomerContactsSection';
import { CustomerBranchesSection } from './CustomerBranchesSection';
import { CustomerFormSelect } from './CustomerFormSelect';
import {
    CUSTOMER_RELATIONSHIP_TYPES,
    CUSTOMER_SEGMENTS,
    CUSTOMER_STATUSES,
} from './customer-form-helpers';
import { useCustomerFormState } from './useCustomerFormState';
import type { Account } from '@/types/account';

interface CustomerFormModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    customer?: Account | null;
}

export function CustomerFormModal({ open, onOpenChange, customer }: CustomerFormModalProps) {
    const formId = useId();
    useDialogBackgroundInert(open);

    const {
        loading,
        saveError,
        saveInFlight,
        saveErrorRef,
        loadingCep,
        isParserOpen,
        setIsParserOpen,
        formData,
        setFormData,
        newTag,
        setNewTag,
        setTargetBranchId,
        handleCompanyParsed,
        handleCepSearch,
        handleSubmit,
        addContact,
        updateContact,
        removeContact,
        setPrimaryContact,
        addBranch,
        updateBranch,
        removeBranch,
        addTag,
        removeTag,
    } = useCustomerFormState({ open, customer, onOpenChange });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!saveInFlight.current) onOpenChange(next); }}>
            <DialogContent className="sm:max-w-[800px] bg-card border-border text-foreground rounded-[var(--radius-panel)] max-h-[var(--ds-form-dialog-max-height)] overflow-y-auto p-0">
                <DialogHeader className="flex flex-col items-stretch gap-3 border-b border-border bg-surface-subtle px-6 py-4 pr-14 sm:flex-row sm:items-center sm:justify-between">
                    <DialogTitle className="text-section-title font-bold text-foreground tracking-normal">
                        {customer ? 'Editar Empresa' : 'Nova Empresa'}
                    </DialogTitle>
                    <DialogDescription className="sr-only">Gerenciar informações, contatos e endereço da empresa.</DialogDescription>
                    {!customer && (
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsParserOpen(true)}
                            className="w-full gap-2 text-primary border-primary/20 hover:bg-primary/10 hover:text-primary sm:w-auto"
                        >
                            <Sparkles className="h-4 w-4" />
                            Preencher com IA (CNPJ/Print)
                        </Button>
                    )}
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-6 p-6">
                    {saveError && (
                        <div ref={saveErrorRef} tabIndex={-1} role="alert" className="rounded-[var(--radius-panel)] border border-destructive/30 bg-destructive-subtle p-3 text-body-ui text-destructive-readable">
                            {saveError}
                        </div>
                    )}

                    {/* Basic Info */}
                    <div className="space-y-4">
                        <ThemeSectionHeader title="Informações Básicas" />
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-name`}>Razão Social / Nome</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-name`}
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                    placeholder="Ex: Minha Empresa Ltda"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <ThemeLabel htmlFor={`${formId}-cnpj`}>CNPJ</ThemeLabel>
                                    <ThemeInput
                                        id={`${formId}-cnpj`}
                                        value={formData.cnpj || ''}
                                        onChange={(e) => setFormData({ ...formData, cnpj: e.target.value })}
                                        placeholder="00.000.000/0000-00"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <ThemeLabel htmlFor={`${formId}-ie`}>Inscrição Estadual</ThemeLabel>
                                    <ThemeInput
                                        id={`${formId}-ie`}
                                        value={formData.ie || ''}
                                        onChange={(e) => setFormData({ ...formData, ie: e.target.value })}
                                        placeholder="Isento ou número"
                                    />
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-segment`}>Segmento</ThemeLabel>
                                <CustomerFormSelect
                                    id={`${formId}-segment`}
                                    ariaLabel="Segmento"
                                    value={formData.segment}
                                    options={CUSTOMER_SEGMENTS}
                                    onValueChange={(val) => setFormData({ ...formData, segment: val })}
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-type`}>Tipo</ThemeLabel>
                                <CustomerFormSelect
                                    id={`${formId}-type`}
                                    ariaLabel="Tipo"
                                    value={formData.relationship_type}
                                    options={CUSTOMER_RELATIONSHIP_TYPES}
                                    onValueChange={(val) => setFormData({ ...formData, relationship_type: val })}
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-status`}>Status</ThemeLabel>
                                <CustomerFormSelect
                                    id={`${formId}-status`}
                                    ariaLabel="Status"
                                    value={formData.status}
                                    options={CUSTOMER_STATUSES}
                                    onValueChange={(val) => setFormData({ ...formData, status: val as Account['status'] })}
                                />
                            </div>
                        </div>

                        {formData.relationship_type === 'Distribuidor' && (
                            <div className="space-y-1 pt-2 animate-in slide-in-from-top-2">
                                <ThemeLabel htmlFor={`${formId}-payment`} className="flex items-center gap-2 text-success-readable">
                                    <CreditCard className="h-3 w-3" /> Condições de Pagamento Padrão
                                </ThemeLabel>
                                <Textarea
                                    id={`${formId}-payment`}
                                    value={formData.payment_terms || ''}
                                    onChange={(e) => setFormData({ ...formData, payment_terms: e.target.value })}
                                    className="bg-background border-border text-foreground min-h-[80px] rounded-[var(--radius-panel)] text-metadata-ui font-medium focus:ring-1 focus:ring-success"
                                    placeholder="Ex: 30/60/90 dias, Antecipado..."
                                />
                            </div>
                        )}

                        <div className="space-y-2 pt-2">
                            <ThemeLabel htmlFor={`${formId}-tags`}>Tags</ThemeLabel>
                            <div className="flex gap-2">
                                <ThemeInput
                                    id={`${formId}-tags`}
                                    value={newTag}
                                    onChange={(e) => setNewTag(e.target.value)}
                                    placeholder="Digite uma tag..."
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                            e.preventDefault();
                                            addTag();
                                        }
                                    }}
                                />
                                <Button type="button" onClick={addTag} aria-label="Adicionar tag" variant="secondary" className="h-[34px] bg-muted hover:bg-muted/80 text-foreground border border-border">
                                    <Plus className="h-4 w-4" />
                                </Button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                {formData.tags?.map((tag) => (
                                    <Badge key={tag} variant="secondary" className="bg-primary/10 text-primary border border-primary/20 rounded-[var(--radius-control)] px-2 py-1 text-metadata-ui font-bold ds-case-default tracking-normal">
                                        {tag}
                                        <button type="button" aria-label={`Remover tag ${tag}`} onClick={() => removeTag(tag)} className="ml-1.5 hover:text-foreground transition-colors">
                                            <X className="h-3 w-3" />
                                        </button>
                                    </Badge>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Address */}
                    <div className="space-y-4 pt-6 border-t border-border">
                        <ThemeSectionHeader title="Endereço" iconColor="bg-stage-proposal" />
                        <div className="grid grid-cols-4 gap-4">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-zip`}>CEP</ThemeLabel>
                                <div className="flex gap-2 relative">
                                    <ThemeInput
                                        id={`${formId}-zip`}
                                        value={formData.zip || ''}
                                        onChange={(e) => setFormData({ ...formData, zip: e.target.value })}
                                        onBlur={handleCepSearch}
                                        className="pr-8"
                                    />
                                    <div className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground">
                                        {loadingCep ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
                                    </div>
                                </div>
                            </div>
                            <div className="col-span-2 space-y-1">
                                <ThemeLabel htmlFor={`${formId}-street`}>Logradouro</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-street`}
                                    value={formData.street || ''}
                                    onChange={(e) => setFormData({ ...formData, street: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-number`}>Número</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-number`}
                                    value={formData.number || ''}
                                    onChange={(e) => setFormData({ ...formData, number: e.target.value })}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-3 gap-4">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-neighborhood`}>Bairro</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-neighborhood`}
                                    value={formData.neighborhood || ''}
                                    onChange={(e) => setFormData({ ...formData, neighborhood: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-city`}>Cidade</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-city`}
                                    value={formData.city || ''}
                                    onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-state`}>Estado</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-state`}
                                    value={formData.state || ''}
                                    onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                                    maxLength={2}
                                />
                            </div>
                        </div>
                    </div>

                    <CustomerContactsSection
                        contacts={formData.contacts || []}
                        onAddContact={addContact}
                        onUpdateContact={updateContact}
                        onRemoveContact={removeContact}
                        onSetPrimary={setPrimaryContact}
                    />

                    <CustomerBranchesSection
                        branches={formData.branches || []}
                        onAddBranch={addBranch}
                        onUpdateBranch={updateBranch}
                        onRemoveBranch={removeBranch}
                        onOpenParser={(id) => {
                            setTargetBranchId(id);
                            setIsParserOpen(true);
                        }}
                    />

                    <DialogFooter className="sticky bottom-0 z-10 border-t border-border bg-card px-4 py-3 sm:px-6">
                        <Button type="button" variant="ghost" disabled={loading} onClick={() => onOpenChange(false)} className="text-muted-foreground">
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading} size="lg" className="w-full sm:w-auto">
                            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {customer ? 'Salvar Alterações' : 'Cadastrar Empresa'}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>

            <CompanyParserModal
                isOpen={isParserOpen}
                onClose={() => setIsParserOpen(false)}
                onDataParsed={handleCompanyParsed}
            />
        </Dialog>
    );
}
