'use client';

import { type Product } from '@/types/product';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { DirectoryMobileDetails } from '@/components/layout/DirectoryMobileDetails';
import { Pencil, Trash2, Package, Copy } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCurrency } from '@/utils/format';

interface ProductsTableProps {
    products: Product[];
    onEdit?: (product: Product) => void;
    onDelete?: (id: string) => void;
    onDuplicate?: (product: Product) => void;
}

const formatBRL = (value: number | undefined) => formatCurrency(value ?? 0);

export function ProductsTable({ products, onEdit, onDelete, onDuplicate }: ProductsTableProps) {
    return (
        <div role="region" aria-label="Tabela de produtos" tabIndex={0} data-qa-region="directory-table" className="min-w-0 max-w-full overflow-x-auto focus-ring bg-card border border-border rounded-[var(--radius-panel)]">
            <table aria-label="Produtos" className="w-full md:min-w-[var(--ds-directory-table-min-width)] ds-directory-data ds-type-table ds-directory-responsive">
                <thead>
                    <tr className="border-b border-border bg-muted/30">
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Produto</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">SKU</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Fabricante</th>
                        <th scope="col" className="text-left ds-type-table-heading text-muted-foreground">Categoria</th>
                        <th scope="col" className="text-right ds-type-table-heading text-muted-foreground">Ações</th>
                    </tr>
                </thead>
                <tbody>
                    {products.map((product, i) => {
                        const category = product.category ? (
                            <span className="px-2 py-0.5 bg-muted rounded-full text-metadata-ui font-bold text-muted-foreground">
                                {product.category}
                            </span>
                        ) : <span className="text-metadata-ui text-muted-foreground">—</span>;
                        return (
                            <tr
                                key={product.id}
                                className={cn(
                                    'border-b border-border/50 hover:bg-muted/20 transition-colors',
                                    i === products.length - 1 && 'border-b-0'
                                )}
                            >
                                <td>
                                    <div className="flex items-center gap-3">
                                        <div className="h-8 w-8 rounded-[var(--radius-control)] bg-info-subtle dark:bg-info/30 flex items-center justify-center shrink-0">
                                            {product.icon ? (
                                                <span className="text-body-ui">{product.icon}</span>
                                            ) : (
                                                <Package className="h-4 w-4 text-foreground" />
                                            )}
                                        </div>
                                        <div>
                                            <p className="font-bold text-foreground text-body-ui leading-tight ds-directory-field">{product.name}</p>
                                            {product.description && (
                                                <p className="text-metadata-ui text-muted-foreground ds-directory-field line-clamp-2" title={product.description}>{product.description}</p>
                                            )}
                                        </div>
                                    </div>
                                    <DirectoryMobileDetails fields={[
                                        ['SKU', product.sku || '—'], ['Fabricante', product.brand || '—'],
                                        ['Categoria', category],
                                    ]} />
                                </td>
                                <td className="font-mono text-metadata-ui text-muted-foreground">
                                    {product.sku || '—'}
                                </td>
                                <td className="text-metadata-ui text-muted-foreground">
                                    {product.brand || '—'}
                                </td>
                                <td>
                                    {category}
                                </td>
                                <td>
                                    <div className="flex justify-end"><RowActionsMenu label={`Ações do produto ${product.name}`} actions={[
                                        onEdit && {label:'Editar', ariaLabel:`Editar produto ${product.name}`, icon:Pencil, onAction:()=>onEdit(product)},
                                        onDuplicate && {label:'Duplicar', ariaLabel:`Duplicar produto ${product.name}`, icon:Copy, onAction:()=>onDuplicate(product)},
                                        onDelete && {label:'Excluir', ariaLabel:`Excluir produto ${product.name}`, icon:Trash2, destructive:true, onAction:()=>onDelete(product.id)}
                                    ]} /></div>
                                </td>
                            </tr>
                        );
                    })}
                </tbody>
            </table>
            {products.length === 0 && (
                <div className="text-center py-12 text-muted-foreground text-body-ui">Nenhum produto encontrado.</div>
            )}
        </div>
    );
}
