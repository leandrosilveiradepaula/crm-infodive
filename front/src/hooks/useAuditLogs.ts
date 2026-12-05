import { useState, useEffect, useCallback } from 'react';
import { getAuditLogs, createAuditLog, type AuditLog } from '@/api-clients/settings';

export const useAuditLogs = () => {
    const [logs, setLogs] = useState<AuditLog[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchLogs = useCallback(async () => {
        try {
            setLoading(true);
            const data = await getAuditLogs();
            setLogs(data);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar logs');
        } finally {
            setLoading(false);
        }
    }, []);

    const addLog = async (log: Omit<AuditLog, 'id' | 'timestamp'>) => {
        try {
            const result = await createAuditLog(log);
            if (!result.success) throw new Error(result.error);
            await fetchLogs();
            return true;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao registrar log');
            return false;
        }
    };

    useEffect(() => {
        fetchLogs();
    }, [fetchLogs]);

    return { logs, loading, error, addLog, refetch: fetchLogs };
};
