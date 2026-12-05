import { useState, useCallback } from 'react';
import { getSalesOrders, createSalesOrder as createSalesOrderAction, updateSalesOrder as updateSalesOrderAction, deleteSalesOrder } from '@/api-clients/sales';
import { toast } from 'sonner';
import type {
    SalesOrder,
    SalesOrderItem,
    SalesOrderInstallment,
    OrderStatus,
    CommissionStatus,
} from '@crm/back/contracts/sales';

export type {
    SalesOrder,
    SalesOrderItem,
    SalesOrderInstallment,
    OrderStatus,
    CommissionStatus,
};

export const useSalesOrders = () => {
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [readError,setReadError]=useState<string|null>(null);

    const fetchSalesOrders = useCallback(async (dealId?: string) => {
        setLoading(true);
        setReadError(null);
        try {
            const result = await getSalesOrders(dealId);
            if (!result.success) throw new Error(result.error);
            return result.data as SalesOrder[];
        } catch (err: any) {
            setReadError('Não foi possível confirmar a lista de vendas.');
            return null;
        } finally {
            setLoading(false);
        }
    }, []);

    const createSalesOrder = async (order: Partial<SalesOrder>, items: Partial<SalesOrderItem>[]) => {
        setLoading(true);
        try {
            const result = await createSalesOrderAction(order, items);
            if (!result.success) throw new Error(result.error);
            return (result as any).data;
        } catch (err: any) {
            setError(err.message);
            toast.error(err.message || 'Erro ao criar pedido');
            return null;
        } finally {
            setLoading(false);
        }
    };

    const updateSalesOrder = async (id: string, updates: Partial<SalesOrder>) => {
        setLoading(true);
        try {
            const result = await updateSalesOrderAction(id, updates);
            if (!result.success) throw new Error(result.error);
            return (result as any).data as SalesOrder;
        } catch (err: any) {
            setError(err.message);
            toast.error(err.message || 'Erro ao atualizar pedido');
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
        } catch (err: any) {
            setError(err.message);
            toast.error(err.message || 'Erro ao atualizar parcela');
            return false;
        } finally {
            setLoading(false);
        }
    };

    return {
        fetchSalesOrders,
        createSalesOrder,
        updateSalesOrder,
        updateInstallment,
        loading,
        readError,
        error
    };
};
