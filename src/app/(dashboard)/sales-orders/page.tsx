'use client';

import { PageHeader } from '@/components/layout/PageHeader';
import SalesList from '../sales/SalesList';

export default function SalesOrdersPage() {
    return (
        <div className="ds-workspace-stack">
            <PageHeader title="Pedidos de Venda" description="Acompanhe o status de faturamento e entrega." />
            <SalesList initialTab="orders" />
        </div>
    );
}
