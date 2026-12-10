/** Legacy installment shape, still used by the screens Story 8.3 replaces. */
export interface SalesOrderInstallment {
    id: string;
    sales_order_id: string;
    organization_id: string;
    amount: number;
    due_date: string;
    status: 'pending' | 'paid' | 'cancelled' | 'overdue';
    created_at: string;
    updated_at: string;
}
