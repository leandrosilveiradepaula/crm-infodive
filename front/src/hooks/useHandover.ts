import { useState, useCallback } from 'react';
import { getHandover, createHandover as createHandoverAction, updateHandover as updateHandoverAction } from '@/api-clients/pipeline';
import type { Handover } from '@crm/back/contracts/handover';

export type { Handover };

export const useHandover = () => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const fetchHandover = useCallback(async (dealId: string) => {
        setLoading(true);
        try {
            const data = await getHandover(dealId);
            return data as Handover | null;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao processar handover');
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    const createHandover = async (handover: Partial<Handover>) => {
        setLoading(true);
        try {
            const data = await createHandoverAction(handover);
            return data as Handover;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao processar handover');
            return null;
        } finally {
            setLoading(false);
        }
    };

    const updateHandover = async (id: string, updates: Partial<Handover>) => {
        setLoading(true);
        try {
            const data = await updateHandoverAction(id, updates);
            return data as Handover;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao processar handover');
            return null;
        } finally {
            setLoading(false);
        }
    };

    return {
        fetchHandover,
        createHandover,
        updateHandover,
        loading,
        error
    };
};
