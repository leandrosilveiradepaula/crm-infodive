import { useState, useCallback } from 'react';
import { getSalesOrders, updateSalesOrderStatus } from '@/api-clients/sales';
import { toast } from 'sonner';
import type { OrderRecord, OrderStatus } from '@crm/back/contracts/order';

export type { OrderRecord, OrderStatus };

const messageOf = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

export const useSalesOrders = () => {
    const [loading, setLoading] = useState(false);
    const [readError, setReadError] = useState<string | null>(null);

    const fetchSalesOrders = useCallback(async (dealId?: string) => {
        setLoading(true);
        setReadError(null);
        try {
            return await getSalesOrders(dealId);
        } catch (error) {
            setReadError(messageOf(error, 'Não foi possível carregar os pedidos.'));
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    const updateOrderStatus = async (order: OrderRecord, status: OrderStatus) => {
        setLoading(true);
        try {
            return await updateSalesOrderStatus(order.id, { revision: order.revision, status });
        } catch (error) {
            toast.error(messageOf(error, 'Não foi possível atualizar o pedido.'));
            return null;
        } finally {
            setLoading(false);
        }
    };

    const updateInstallment = async (installmentId: string, status: string) => {
        setLoading(true);
        try {
            const { updateInstallmentStatusAction } = await import('@/api-clients/sales');
            const result = await updateInstallmentStatusAction(installmentId, status);
            if (!result.success) throw new Error(result.error);
            return true;
        } catch (error) {
            toast.error(messageOf(error, 'Erro ao atualizar parcela'));
            return false;
        } finally {
            setLoading(false);
        }
    };

    return { fetchSalesOrders, updateOrderStatus, updateInstallment, loading, readError };
};
