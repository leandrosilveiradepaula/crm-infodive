'use client';

import { useId } from 'react';
import { CreditCard, Loader2, Plus, Search, X } from 'lucide-react';

import { Dialog } from '@/components/ui/dialog';
import { FormDialogContent, FormDialogHeader, FormDialogForm, FormDialogFields, FormDialogFooter } from '@/components/layout/FormDialogComposition';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { ThemeInput, ThemeLabel, ThemeSectionHeader } from '@/components/ui/theme/ThemeComponents';

import { CustomerBranchesSection } from './CustomerBranchesSection';
import { CustomerFormSelect } from './CustomerFormSelect';
import {
    CUSTOMER_RELATIONSHIP_TYPES,
    CUSTOMER_SEGMENTS,
    CUSTOMER_STATUSES,
} from './customer-form-helpers';
import { useCustomerFormState } from './useCustomerFormState';
import type { Account } from '@crm/back/contracts/account';

interface CustomerFormModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    customer?: Account | null;
    billingOnly?: boolean;
    onSaved?: (account: Account) => void;
}

export function CustomerFormModal({
    open,
    onOpenChange,
    customer,
    billingOnly = false,
    onSaved,
}: CustomerFormModalProps) {
    const formId = useId();
    useDialogBackgroundInert(open);

    const {
        loading,
        saveError,
        saveInFlight,
        saveErrorRef,
        loadingCep,
        formData,
        setFormData,
        newTag,
        setNewTag,
        handleCepSearch,
        handleSubmit,
        addBranch,
        updateBranch,
        removeBranch,
        addTag,
        removeTag,
    } = useCustomerFormState({ open, customer, billingOnly, onOpenChange, onSaved });

    return (
        <Dialog open={open} onOpenChange={(next) => { if (!saveInFlight.current) onOpenChange(next); }}>
            <FormDialogContent width="wide">
                <FormDialogHeader
                    title={customer ? (billingOnly ? 'Editar Faturamento da Empresa' : 'Editar Empresa') : 'Nova Empresa'}
                    description={
                        billingOnly
                            ? 'Operações pode atualizar apenas CNPJ, inscrição estadual, endereço e condições de pagamento.'
                            : 'Gerenciar informações cadastrais, endereço, faturamento e filiais da empresa.'
                    }
                />

                <FormDialogForm onSubmit={handleSubmit}>
                    <FormDialogFields layout="stack">
                    {saveError && (
                        <div ref={saveErrorRef} tabIndex={-1} role="alert" className="rounded-[var(--radius-panel)] border border-destructive/30 bg-destructive-subtle p-3 text-body-ui text-destructive-readable">
                            {saveError}
                        </div>
                    )}
                    {/* Basic Info */}
                    <div className="space-y-4">
                        <ThemeSectionHeader title="Informações Básicas" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--ds-form-dialog-field-gap)]">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-name`}>Razão Social / Nome</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-name`}
                                    value={formData.name || ''}
                                    disabled={billingOnly}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                    placeholder="Ex: Minha Empresa Ltda"
                                />
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--ds-form-dialog-field-gap)]">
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

                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-[var(--ds-form-dialog-field-gap)]">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-phone`}>Telefone</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-phone`}
                                    value={formData.phone || ''}
                                    disabled={billingOnly}
                                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                                    placeholder="(11) 99999-9999"
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-segment`}>Segmento</ThemeLabel>
                                {billingOnly ? (
                                    <ThemeInput id={`${formId}-segment`} value={formData.segment || 'Geral'} disabled />
                                ) : (
                                    <CustomerFormSelect
                                        id={`${formId}-segment`}
                                        ariaLabel="Segmento"
                                        value={formData.segment}
                                        options={CUSTOMER_SEGMENTS}
                                        onValueChange={(val) => setFormData({ ...formData, segment: val })}
                                    />
                                )}
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-type`}>Tipo</ThemeLabel>
                                {billingOnly ? (
                                    <ThemeInput id={`${formId}-type`} value={formData.relationship_type || 'Cliente'} disabled />
                                ) : (
                                    <CustomerFormSelect
                                        id={`${formId}-type`}
                                        ariaLabel="Tipo"
                                        value={formData.relationship_type}
                                        options={CUSTOMER_RELATIONSHIP_TYPES}
                                        onValueChange={(val) => setFormData({ ...formData, relationship_type: val })}
                                    />
                                )}
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-status`}>Status</ThemeLabel>
                                {billingOnly ? (
                                    <ThemeInput id={`${formId}-status`} value={formData.status || 'Ativo'} disabled />
                                ) : (
                                    <CustomerFormSelect
                                        id={`${formId}-status`}
                                        ariaLabel="Status"
                                        value={formData.status}
                                        options={CUSTOMER_STATUSES}
                                        onValueChange={(val) => setFormData({ ...formData, status: val as Account['status'] })}
                                    />
                                )}
                            </div>
                        </div>

                        <div className="space-y-1 pt-2">
                            <ThemeLabel htmlFor={`${formId}-payment`} className="flex items-center gap-2 text-success-readable">
                                <CreditCard className="h-3 w-3" /> Condições de Pagamento / Faturamento
                            </ThemeLabel>
                            <Textarea
                                id={`${formId}-payment`}
                                value={formData.payment_terms || ''}
                                onChange={(e) => setFormData({ ...formData, payment_terms: e.target.value })}
                                className="bg-background border-border text-foreground min-h-[72px] rounded-[var(--radius-panel)] text-metadata-ui font-medium focus:ring-1 focus:ring-success"
                                placeholder="Ex: 30/60/90 dias, boleto, faturamento direto..."
                            />
                        </div>

                        {!billingOnly && (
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
                        )}
                    </div>

                    {/* Address */}
                    <div className="space-y-4 pt-6 border-t border-border">
                        <ThemeSectionHeader title="Endereço" iconColor="bg-stage-proposal" />
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-[var(--ds-form-dialog-field-gap)]">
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
                            <div className="sm:col-span-2 space-y-1">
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
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-[var(--ds-form-dialog-field-gap)]">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-complement`}>Complemento</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-complement`}
                                    value={formData.complement || ''}
                                    onChange={(e) => setFormData({ ...formData, complement: e.target.value })}
                                />
                            </div>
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

                    <CustomerBranchesSection
                        branches={formData.branches || []}
                        billingOnly={billingOnly}
                        onAddBranch={addBranch}
                        onUpdateBranch={updateBranch}
                        onRemoveBranch={removeBranch}
                    />

                    </FormDialogFields>
                    <FormDialogFooter>
                        <Button type="button" variant="ghost" size="lg" disabled={loading} onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading} size="lg" className="w-full sm:w-auto">
                            {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            {customer ? 'Salvar Alterações' : 'Cadastrar Empresa'}
                        </Button>
                    </FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog>
    );
}
