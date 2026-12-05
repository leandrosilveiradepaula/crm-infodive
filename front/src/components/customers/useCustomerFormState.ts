'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { createAccount, updateAccount } from '@/api-clients/customers';
import { CONFIG } from '@/lib/config';
import type { Account, AccountBranch, AccountContact } from '@/types/account';
import {
    applyParsedCompanyData,
    createEmptyBranch,
    createEmptyContact,
    createEmptyCustomerFormData,
    type ParsedCompanyData,
} from './customer-form-helpers';

interface UseCustomerFormStateOptions {
    open: boolean;
    customer?: Account | null;
    onOpenChange: (open: boolean) => void;
}

export function useCustomerFormState({
    open,
    customer,
    onOpenChange,
}: UseCustomerFormStateOptions) {
    const router = useRouter();
    const [loading, setLoading] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);
    const saveInFlight = useRef(false);
    const saveErrorRef = useRef<HTMLDivElement>(null);
    const [loadingCep, setLoadingCep] = useState(false);
    const [isParserOpen, setIsParserOpen] = useState(false);
    const [formData, setFormData] = useState<Partial<Account>>(() =>
        customer ? { ...customer } : createEmptyCustomerFormData(),
    );
    const [newTag, setNewTag] = useState('');
    const [targetBranchId, setTargetBranchId] = useState<string | null>(null);

    const resetKey = `${open ? 'open' : 'closed'}:${customer?.id ?? 'new'}:${customer?.aggregate_revision ?? ''}`;
    const [syncedKey, setSyncedKey] = useState(resetKey);
    if (syncedKey !== resetKey) {
        setSyncedKey(resetKey);
        setSaveError(null);
        setFormData(customer ? { ...customer } : createEmptyCustomerFormData());
    }

    useEffect(() => {
        if (saveError) saveErrorRef.current?.focus();
    }, [saveError]);

    const handleCompanyParsed = (data: ParsedCompanyData) => {
        setFormData((prev) => applyParsedCompanyData(prev, data, targetBranchId));
        if (targetBranchId) setTargetBranchId(null);
    };

    const handleCepSearch = async () => {
        if (!formData.zip || formData.zip.length < 8) return;
        setLoadingCep(true);
        try {
            const cleanZip = formData.zip.replace(/\D/g, '');
            const res = await fetch(`${CONFIG.API.VIACEP}/${cleanZip}/json/`);
            const data = await res.json();
            if (!data.erro) {
                setFormData((prev) => ({
                    ...prev,
                    street: data.logradouro,
                    neighborhood: data.bairro,
                    city: data.localidade,
                    state: data.uf,
                }));
            }
        } catch {
            toast.error('Não foi possível consultar o CEP.');
        } finally {
            setLoadingCep(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saveInFlight.current) return;
        saveInFlight.current = true;
        setLoading(true);
        setSaveError(null);
        try {
            const result = customer
                ? await updateAccount(customer.id, formData)
                : await createAccount(formData);
            if (!result.success) {
                setSaveError(result.error || 'Gravação da empresa não confirmada.');
                return;
            }
            onOpenChange(false);
            router.refresh();
        } catch {
            setSaveError('Não foi possível confirmar a gravação. Revise o cadastro antes de tentar novamente.');
        } finally {
            saveInFlight.current = false;
            setLoading(false);
        }
    };

    const addContact = () => {
        const newContact = createEmptyContact(formData.contacts?.length === 0);
        setFormData((prev) => ({ ...prev, contacts: [...(prev.contacts || []), newContact] }));
    };

    const updateContact = (id: string, field: keyof AccountContact, value: string | boolean) => {
        setFormData((prev) => ({
            ...prev,
            contacts: prev.contacts?.map((c) => (c.id === id ? { ...c, [field]: value } : c)),
        }));
    };

    const removeContact = (id: string) => {
        setFormData((prev) => ({
            ...prev,
            contacts: prev.contacts?.filter((c) => c.id !== id),
        }));
    };

    const setPrimaryContact = (id: string) => {
        setFormData((prev) => ({
            ...prev,
            contacts: prev.contacts?.map((c) => ({ ...c, is_primary: c.id === id })),
        }));
    };

    const addBranch = () => {
        const newBranch = createEmptyBranch();
        setFormData((prev) => ({ ...prev, branches: [...(prev.branches || []), newBranch] }));
    };

    const updateBranch = (id: string, field: keyof AccountBranch, value: string) => {
        setFormData((prev) => ({
            ...prev,
            branches: prev.branches?.map((b) => (b.id === id ? { ...b, [field]: value } : b)),
        }));
    };

    const removeBranch = (id: string) => {
        setFormData((prev) => ({
            ...prev,
            branches: prev.branches?.filter((b) => b.id !== id),
        }));
    };

    const addTag = () => {
        if (!newTag.trim()) return;
        setFormData((prev) => ({
            ...prev,
            tags: [...(prev.tags || []), newTag.trim()],
        }));
        setNewTag('');
    };

    const removeTag = (tag: string) => {
        setFormData((prev) => ({
            ...prev,
            tags: prev.tags?.filter((t) => t !== tag),
        }));
    };

    return {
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
    };
}
