'use client';

import { useCallback, useEffect, useState } from 'react';
import type { OrderRecord } from '@crm/back/contracts/order';
import { getSalesOrders } from '@/api-clients/sales';
import { FilterBar, FilterControls, FilterSelect } from '@/components/layout/FilterBar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingSpinner } from '@/components/ui/loading-spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ThemeInput } from '@/components/ui/theme/ThemeComponents';
import { formatCurrency, formatDate } from '@/utils/format';

type PaymentFilter = 'all' | 'pending' | 'paid';

/** Orders with a commission; the back decides which ones this actor sees and what each is worth. */
export function StatementTab() {
    const [orders, setOrders] = useState<OrderRecord[] | null>(null);
    const [error, setError] = useState('');
    const [seller, setSeller] = useState('all');
    const [status, setStatus] = useState<PaymentFilter>('all');
    const [month, setMonth] = useState('');

    const load = useCallback(() => getSalesOrders().then(
        (rows) => { setError(''); setOrders(rows); },
        (failure: unknown) => setError(failure instanceof Error ? failure.message : 'Não foi possível carregar o extrato.'),
    ), []);
    useEffect(() => { void load(); }, [load]);

    if (error) {
        return (
            <div className="flex flex-wrap items-center gap-2">
                <p role="alert" className="ds-type-body text-destructive-readable">{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Tentar novamente</Button>
            </div>
        );
    }
    if (!orders) return <LoadingSpinner />;

    const withCommission = orders.flatMap((order) => order.commission_cents === null
        ? [] : [{ ...order, commission_cents: order.commission_cents, paid: order.status === 'comissao_paga' }]);
    const sellers = [...new Set(withCommission.map((order) => order.seller_name ?? 'Sem vendedor'))].sort();
    const rows = withCommission.filter((order) => (seller === 'all' || (order.seller_name ?? 'Sem vendedor') === seller)
        && (status === 'all' || order.paid === (status === 'paid'))
        && order.created_at.startsWith(month));

    return (
        <div className="space-y-4">
            <FilterBar>
                <FilterControls>
                    <FilterSelect aria-label="Filtrar comissões por vendedor" value={seller} onChange={(event) => setSeller(event.target.value)}>
                        <option value="all">Todos os Vendedores</option>
                        {sellers.map((name) => <option key={name} value={name}>{name}</option>)}
                    </FilterSelect>
                    <FilterSelect aria-label="Filtrar comissões por status" value={status} onChange={(event) => setStatus(event.target.value as PaymentFilter)}>
                        <option value="all">Todos os Status</option>
                        <option value="pending">Pendente</option>
                        <option value="paid">Paga</option>
                    </FilterSelect>
                    <ThemeInput type="month" aria-label="Filtrar comissões por mês" value={month} onChange={(event) => setMonth(event.target.value)} />
                </FilterControls>
            </FilterBar>

            <div className="overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-card" tabIndex={0} role="region" aria-label="Tabela de comissões, rolável horizontalmente">
                <Table>
                    <TableHeader>
                        <TableRow>
                            <TableHead>Pedido</TableHead>
                            <TableHead>Vendedor</TableHead>
                            <TableHead>Data do Pedido</TableHead>
                            <TableHead className="text-right">Total do Pedido</TableHead>
                            <TableHead className="text-right">Comissão</TableHead>
                            <TableHead>Status</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">Nenhuma comissão encontrada para os filtros selecionados.</TableCell>
                            </TableRow>
                        )}
                        {rows.map((order) => (
                            <TableRow key={order.id}>
                                <TableCell>
                                    <p className="ds-type-emphasis text-foreground">{order.deal?.title ?? 'Pedido avulso'}</p>
                                    <p className="ds-type-metadata text-muted-foreground">{order.deal?.customer.name ?? 'Cliente não informado'}</p>
                                </TableCell>
                                <TableCell>{order.seller_name ?? 'Sem vendedor'}</TableCell>
                                <TableCell>{formatDate(order.created_at)}</TableCell>
                                <TableCell className="text-right tabular-nums">{formatCurrency(order.total_cents / 100)}</TableCell>
                                <TableCell className="text-right tabular-nums ds-type-emphasis">{formatCurrency(order.commission_cents / 100)}</TableCell>
                                <TableCell>
                                    <Badge variant="outline" className={order.paid
                                        ? 'bg-success-subtle text-success-readable border-success/20'
                                        : 'bg-warning-subtle text-warning-readable border-warning/20'}>
                                        {order.paid ? 'Paga' : 'Pendente'}
                                    </Badge>
                                </TableCell>
                            </TableRow>
                        ))}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
