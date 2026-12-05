import React from 'react';
import SalesList from './SalesList';
import { PageHeader } from '@/components/layout/PageHeader';

export const metadata = {
    title: 'Vendas | Infodive CRM',
    description: 'Gerenciamento de pedidos e ciclo de vida de vendas.',
};

export default async function SalesPage({
    searchParams,
}: {
    searchParams: Promise<{ tab?: string }>;
}) {
    const { tab } = await searchParams;

    return (
        <div className="flex-1 ds-workspace-stack">
            <PageHeader 
                title="Gestão de Vendas" 
                description="Acompanhe o ciclo completo desde a geração do pedido até o pagamento da comissão." 
            />

            <SalesList initialTab={tab === 'orders' ? 'orders' : 'dashboard'} />
        </div>
    );
}
