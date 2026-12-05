import { useState, useEffect, useCallback } from 'react';
import { getUserProfiles as getUsers, updateUserAction } from '@/api-clients/settings';
import type { UserProfile, CommissionRules, QuarterlyGoals } from '@crm/back/contracts/user';

export type { UserProfile, CommissionRules, QuarterlyGoals };

export const useUsers = () => {
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchUsers = useCallback(async () => {
        try {
            setLoading(true);
            const result = await getUsers();
            if (!result.success) throw new Error(result.error);
            setUsers(result.data as UserProfile[]);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao carregar usuários');
        } finally {
            setLoading(false);
        }
    }, []);

    const updateUser = async (userId: string, updates: Partial<UserProfile>) => {
        try {
            // Optimistic update
            setUsers(currentUsers => currentUsers.map(u =>
                u.id === userId ? { ...u, ...updates } : u
            ));

            const result = await updateUserAction(userId, updates);

            if (!result.success) {
                // Revert on error
                await fetchUsers();
                throw new Error(result.error);
            }

            return true;
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Erro ao atualizar usuário');
            return false;
        }
    };

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    return { users, loading, error, refetch: fetchUsers, updateUser };
};
