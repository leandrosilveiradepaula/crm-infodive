import { useState, useEffect, useCallback } from 'react';
import { getContacts, createContact as createContactAction, updateContact as updateContactAction, deleteContact as deleteContactAction } from '@/api-clients/contacts';
import { Contact } from '@/types/contact';

export const useContacts = () => {
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchContacts = useCallback(async () => {
        try {
            setLoading(true);
            const { contacts: data, error } = await getContacts();

            if (error) throw new Error(error);
            setContacts(data as Contact[]);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro na operação de contato');
        } finally {
            setLoading(false);
        }
    }, []);

    const addContact = async (contact: Partial<Contact>) => {
        try {
            const result = await createContactAction(contact);
            if (!result.success) throw new Error(result.error || 'Não foi possível criar o contato.');
            await fetchContacts();
            return true;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro na operação de contato');
            return false;
        }
    };

    const updateContact = async (id: string, updates: Partial<Contact>) => {
        try {
            const result = await updateContactAction(id, updates);
            if (!result.success) throw new Error('Atualização do contato não confirmada.');
            await fetchContacts();
            return true;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro na operação de contato');
            return false;
        }
    };

    const deleteContact = async (id: string) => {
        try {
            const result = await deleteContactAction(id);
            if (!result.success) throw new Error('Exclusão do contato não confirmada.');
            await fetchContacts();
            return true;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro na operação de contato');
            return false;
        }
    };

    useEffect(() => {
        fetchContacts();
    }, [fetchContacts]);

    return { contacts, loading, error, addContact, updateContact, deleteContact, refetch: fetchContacts };
};
