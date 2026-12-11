'use client';

import { useState } from 'react';
import { DollarSign, Search } from 'lucide-react';
import { FilterBar } from '@/components/layout/FilterBar';
import { Badge } from '@/components/ui/badge';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ThemeInput } from '@/components/ui/theme/ThemeComponents';
import type { OrderRecord } from '@/hooks/useSalesOrders';
import { formatCurrency } from '@/utils/format';

interface CommissionsTabProps {
    orders: OrderRecord[];
}

export function CommissionsTab({ orders }: CommissionsTabProps) {
    const [searchTerm, setSearchTerm] = useState('');
    const term = searchTerm.toLowerCase();
    const filtered = orders.filter(order =>
        [order.seller_name, order.deal?.title, order.deal?.customer.name]
            .some(value => (value ?? '').toLowerCase().includes(term)));

    return (
        <div className="space-y-6">
            <p role="status" className="rounded-[var(--radius-panel)] border border-border bg-warning-subtle p-4 text-body-ui text-warning-readable">
                O pagamento de comissão está sendo refeito e volta em uma próxima atualização.
                A lista mostra a situação, o total e a comissão de cada Pedido.
            </p>

            <FilterBar>
                <div className="relative flex-1 max-w-md group">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                    <ThemeInput
                        aria-label="Buscar comissões"
                        placeholder="Buscar por vendedor ou negócio..."
                        className="pl-11 bg-background/50 border-border focus:bg-background transition-all"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
            </FilterBar>

            <div className="border border-border rounded-[var(--radius-panel)] bg-card/30 overflow-hidden shadow-control-ui">
                <Table>
                    <TableHeader className="bg-muted/50">
                        <TableRow className="border-border hover:bg-transparent text-metadata-ui font-semibold ds-case-default tracking-normal">
                            <TableHead className="py-5">Comissão</TableHead>
                            <TableHead className="py-5">Vendedor</TableHead>
                            <TableHead className="py-5">Cliente / Negócio</TableHead>
                            <TableHead className="py-5 text-right">Total do Pedido</TableHead>
                            <TableHead className="py-5 text-right">Valor da comissão</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filtered.length === 0 ? (
                            <TableRow>
                                <TableCell colSpan={5} className="py-20">
                                    <PremiumEmptyState
                                        icon={DollarSign}
                                        title="Nenhum pedido encontrado"
                                        description={searchTerm
                                            ? 'Não encontramos pedidos com a busca aplicada.'
                                            : 'Ainda não há pedidos registrados.'}
                                        variant="compact"
                                    />
                                </TableCell>
                            </TableRow>
                        ) : (
                            filtered.map(order => (
                                <TableRow key={order.id} className="border-border/50">
                                    <TableCell className="py-5">
                                        <Badge
                                            variant="outline"
                                            className={`text-metadata-ui font-semibold ds-case-default ${order.status === 'comissao_paga'
                                                ? 'bg-success-subtle text-success-readable border-success/20'
                                                : 'bg-warning-subtle text-warning-readable border-warning/20'}`}
                                        >
                                            {order.status === 'comissao_paga' ? 'Paga' : 'Pendente'}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="py-5 text-body-ui font-semibold text-foreground">
                                        {order.seller_name ?? 'Sem vendedor'}
                                    </TableCell>
                                    <TableCell className="py-5">
                                        <div className="flex flex-col">
                                            <span className="text-metadata-ui font-semibold text-foreground">{order.deal?.customer.name ?? 'Cliente não informado'}</span>
                                            <span className="text-metadata-ui text-muted-foreground mt-0.5">{order.deal?.title ?? 'Pedido avulso'}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="py-5 text-right text-body-ui font-semibold text-foreground">
                                        {formatCurrency(order.total_cents / 100)}
                                    </TableCell>
                                    <TableCell className="py-5 text-right text-body-ui font-semibold text-foreground">
                                        {order.commission_cents === null ? '-' : formatCurrency(order.commission_cents / 100)}
                                    </TableCell>
                                </TableRow>
                            ))
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}
