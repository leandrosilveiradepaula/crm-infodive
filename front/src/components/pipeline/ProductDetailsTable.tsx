import { useState } from 'react';
import { Check, Edit2, Trash2, Package } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import { formatCurrency } from '@/utils/format';
import {
    calculateCostFromSalesPrice,
    calculateSalesPriceFromCost,
    sumBundleSubItemsCost,
} from '@/utils/productFinancialCalculations';
import { BundleRenderer } from './ProductBundleEditor';

export interface ProductDetailRow {
    id?: string;
    sku?: string;
    name?: string;
    display_name?: string | null;
    description?: string;
    quantity?: number;
    unit_price?: number;
}

interface ProductDetailsTableProps {
    details: ProductDetailRow[];
    isDealEditing: boolean;
    onUpdate: (d: ProductDetailRow[]) => void;
    isBidMode?: boolean;
    productMargin?: number;
    proposalSpecs?: number[];
    onProposalSpecsChange?: (indices: number[]) => void;
}

export const ProductDetailsTable = ({
    details,
    isDealEditing,
    onUpdate,
    isBidMode = false,
    productMargin = 0,
    proposalSpecs,
    onProposalSpecsChange,
}: ProductDetailsTableProps) => {
    const [editingRows, setEditingRows] = useState<number[]>([]);
    const [closedFreshRows, setClosedFreshRows] = useState<Set<number>>(new Set());
    const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set());

    if (details.length === 0 && !isDealEditing) {
        return (
            <div className="bg-muted/20 border border-border rounded-[var(--radius-panel)] px-4 py-12 text-center flex flex-col items-center gap-3">
                <Package className="h-10 w-10 text-muted-foreground/50" />
                <p className="text-body-ui text-muted-foreground">Nenhum item adicionado a esta oportunidade.</p>
            </div>
        );
    }

    const isFreshRowOpen = (detail: ProductDetailRow, idx: number) =>
        isDealEditing && !closedFreshRows.has(idx) && !detail.sku && !detail.description;

    const ensureEditing = (idx: number) => {
        setEditingRows((prev) => (prev.includes(idx) ? prev : [...prev, idx]));
    };

    const toggleEdit = (idx: number, detail: ProductDetailRow) => {
        const currentlyOpen = editingRows.includes(idx) || isFreshRowOpen(detail, idx);
        if (currentlyOpen) {
            setEditingRows((prev) => prev.filter((i) => i !== idx));
            setClosedFreshRows((prev) => {
                const next = new Set(prev);
                next.add(idx);
                return next;
            });
        } else {
            setEditingRows((prev) => [...prev, idx]);
            setClosedFreshRows((prev) => {
                const next = new Set(prev);
                next.delete(idx);
                return next;
            });
        }
    };

    const toggleSelectRow = (idx: number) => {
        setSelectedRows((prev) => {
            const next = new Set(prev);
            if (next.has(idx)) next.delete(idx);
            else next.add(idx);
            return next;
        });
    };

    const toggleSelectAll = () => {
        if (selectedRows.size === details.length && details.length > 0) {
            setSelectedRows(new Set());
        } else {
            setSelectedRows(new Set(details.map((_, idx) => idx)));
        }
    };

    const handleBulkDelete = () => {
        if (selectedRows.size === 0) return;
        if (!window.confirm(`Remover ${selectedRows.size} item(ns) selecionado(s)?`)) return;
        onUpdate(details.filter((_, idx) => !selectedRows.has(idx)));
        setSelectedRows(new Set());
    };

    const updateRow = (idx: number, patch: Partial<ProductDetailRow>) => {
        ensureEditing(idx);
        const updated = [...details];
        updated[idx] = { ...updated[idx], ...patch };
        onUpdate(updated);
    };

    const isAllSelected = details.length > 0 && selectedRows.size === details.length;

    const grandTotal = details.reduce((acc, d) => {
        const qty = Number(d.quantity) || 0;
        const val = Number(d.unit_price) || 0;
        const price = isBidMode ? val : calculateSalesPriceFromCost(val, productMargin);
        return acc + qty * price;
    }, 0);

    return (
        <div className="bg-card rounded-[var(--radius-panel)] overflow-hidden shadow-control-ui border border-border">
            {isDealEditing && selectedRows.size > 0 && (
                <div className="px-4 py-3 bg-destructive/10 border-b border-destructive/20 flex justify-end">
                    <button
                        onClick={handleBulkDelete}
                        className="flex items-center gap-2 px-4 py-2 bg-destructive text-destructive-foreground rounded-[var(--radius-control)] font-medium text-metadata-ui hover:bg-destructive/90 transition-all"
                    >
                        <Trash2 className="h-4 w-4" />
                        Remover {selectedRows.size} Selecionado(s)
                    </button>
                </div>
            )}
            <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead className="bg-muted/50 border-b border-border">
                        <tr>
                            <th className="px-4 py-3 text-center w-12">
                                <div className="flex items-center justify-center">
                                    <input
                                        type="checkbox"
                                        checked={isAllSelected}
                                        onChange={toggleSelectAll}
                                        className="h-4 w-4 rounded border-input bg-background"
                                        title="Selecionar todos"
                                    />
                                </div>
                            </th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal w-40">SKU/PartNumber</th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal">
                                Descrição
                                <span className="ml-1 text-primary/60 normal-case font-normal text-metadata-ui">(+ nome na proposta)</span>
                            </th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-center w-24">Qtd</th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-right w-32">
                                {isBidMode ? 'Preço Venda' : 'Custo'}
                            </th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-center w-24">Margem (%)</th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-right w-32">
                                {isBidMode ? 'Custo (Calc)' : 'Preço Venda'}
                            </th>
                            <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-right w-32">Total</th>
                            {onProposalSpecsChange && (
                                <th className="px-4 py-3 text-metadata-ui font-semibold text-warning-readable ds-case-default tracking-normal text-center w-20" title="Marcar para aparecer nas Specs Técnicas da proposta">
                                    📄 Proposta
                                </th>
                            )}
                            {isDealEditing && <th className="px-4 py-3 text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal text-center w-24">Ações</th>}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                        {details.map((detail, idx) => {
                            const isRowEditing = editingRows.includes(idx) || isFreshRowOpen(detail, idx);
                            const rawValue = detail.unit_price || 0;
                            const qty = detail.quantity || 0;

                            const displayPrice = isBidMode ? rawValue : calculateSalesPriceFromCost(rawValue, productMargin);
                            const displayCost = isBidMode ? calculateCostFromSalesPrice(rawValue, productMargin) : rawValue;
                            const lineTotal = displayPrice * qty;

                            return (
                                <tr key={idx} className={`group transition-colors ${selectedRows.has(idx) ? 'bg-muted/50' : 'hover:bg-muted/30'}`}>
                                    <td className="px-4 py-3 text-center">
                                        <input
                                            type="checkbox"
                                            checked={selectedRows.has(idx)}
                                            onChange={() => toggleSelectRow(idx)}
                                            className="h-4 w-4 rounded border-input bg-background"
                                        />
                                    </td>
                                    <td className="px-4 py-3">
                                        {isRowEditing ? (
                                            <input
                                                type="text"
                                                className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none ds-type-control"
                                                placeholder="SKU"
                                                value={detail.sku || ''}
                                                onChange={(e) => updateRow(idx, { sku: e.target.value })}
                                            />
                                        ) : (
                                            <p className="text-body-ui font-medium text-foreground">{detail.sku || '---'}</p>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        {isRowEditing ? (
                                            <div className="space-y-2">
                                                <div>
                                                    <label className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal block mb-1">Nome Técnico (IBM)</label>
                                                    <input
                                                        type="text"
                                                        className="w-full bg-muted/30 border border-input rounded-[var(--radius-control)] px-3 py-1.5 text-muted-foreground outline-none cursor-not-allowed ds-type-control ds-control-code"
                                                        value={detail.name || ''}
                                                        readOnly
                                                        title="Nome original do catálogo — não editável aqui"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-metadata-ui font-bold text-primary ds-case-default tracking-normal block mb-1">📄 Nome na Proposta</label>
                                                    <input
                                                        type="text"
                                                        className="w-full bg-background border border-primary/30 rounded-[var(--radius-control)] px-3 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none placeholder:text-muted-foreground/50 ds-type-control"
                                                        placeholder={`${detail.name || 'Nome para o cliente...'}`}
                                                        value={detail.display_name || ''}
                                                        onChange={(e) => updateRow(idx, { display_name: e.target.value || null })}
                                                    />
                                                </div>
                                                <div>
                                                    <label className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal block mb-1">Descrição Interna</label>
                                                    <input
                                                        type="text"
                                                        className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none ds-type-control"
                                                        placeholder="Descrição"
                                                        value={detail.description || ''}
                                                        onChange={(e) => updateRow(idx, { description: e.target.value })}
                                                    />
                                                </div>
                                            </div>
                                        ) : (
                                            <div className="py-1">
                                                {detail.description?.trim().startsWith('[') ? (
                                                    <BundleRenderer
                                                        jsonString={detail.description}
                                                        isEditingEnabled={isDealEditing}
                                                        onUpdate={(newJson) => {
                                                            const updated = [...details];
                                                            updated[idx] = {
                                                                ...updated[idx],
                                                                description: newJson,
                                                                unit_price: sumBundleSubItemsCost(newJson),
                                                            };
                                                            onUpdate(updated);
                                                        }}
                                                    />
                                                ) : (
                                                    <div className="space-y-0.5">
                                                        {detail.display_name ? (
                                                            <>
                                                                <p className="text-body-ui font-semibold text-foreground">{detail.display_name}</p>
                                                                <p className="text-metadata-ui text-muted-foreground/60 font-mono truncate" title={detail.name}>{detail.name}</p>
                                                            </>
                                                        ) : (
                                                            <p className="text-body-ui text-muted-foreground">{detail.description || detail.name || '---'}</p>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        {isRowEditing ? (
                                            <input
                                                type="number"
                                                className="w-full bg-background border border-input rounded-[var(--radius-control)] px-2 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none text-center ds-type-control"
                                                value={detail.quantity ?? ''}
                                                onFocus={(e) => e.target.select()}
                                                onChange={(e) => updateRow(idx, { quantity: Number(e.target.value) || 0 })}
                                            />
                                        ) : (
                                            <Badge variant="outline" className="font-mono font-medium">{detail.quantity || 0}</Badge>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        {isRowEditing ? (
                                            <ThemeCurrencyInput
                                                className="w-full bg-background border border-input rounded-[var(--radius-control)] px-2 py-1.5 text-body-ui text-foreground focus:ring-1 focus:ring-primary outline-none text-right"
                                                value={detail.unit_price ?? 0}
                                                onChange={(e) => updateRow(idx, { unit_price: Number(e.target.value) || 0 })}
                                            />
                                        ) : (
                                            <p className="text-body-ui font-medium text-foreground">{formatCurrency(isBidMode ? displayPrice : displayCost)}</p>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-center">
                                        <Badge variant="secondary" className="font-mono text-metadata-ui">{productMargin}%</Badge>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <p className="text-body-ui text-muted-foreground">{formatCurrency(isBidMode ? displayCost : displayPrice)}</p>
                                    </td>
                                    <td className="px-4 py-3 text-right">
                                        <div className="flex flex-col items-end">
                                            <p className={`text-body-ui font-bold ${isBidMode ? 'text-primary' : 'text-success-readable dark:text-success-readable'}`}>
                                                {formatCurrency(lineTotal)}
                                            </p>
                                            <span className="text-metadata-ui text-muted-foreground ds-case-default">Total Venda</span>
                                        </div>
                                    </td>
                                    {onProposalSpecsChange && (
                                        <td className="px-4 py-3 text-center">
                                            <input
                                                type="checkbox"
                                                title="Incluir como característica técnica na proposta"
                                                checked={proposalSpecs?.includes(idx) ?? false}
                                                onChange={() => {
                                                    const current = proposalSpecs || [];
                                                    const next = current.includes(idx)
                                                        ? current.filter((i) => i !== idx)
                                                        : [...current, idx].sort((a, b) => a - b);
                                                    onProposalSpecsChange(next);
                                                }}
                                                className="h-4 w-4 rounded border-warning accent-warning"
                                            />
                                        </td>
                                    )}
                                    {isDealEditing && (
                                        <td className="px-4 py-3 text-center">
                                            <div className="flex items-center justify-center gap-1">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => toggleEdit(idx, detail)}
                                                    className={isRowEditing
                                                        ? 'h-8 w-8 text-success-readable hover:text-success-readable hover:bg-success-subtle dark:hover:bg-success-subtle'
                                                        : 'h-8 w-8 text-muted-foreground hover:text-primary'
                                                    }
                                                >
                                                    {isRowEditing ? <Check className="h-4 w-4" /> : <Edit2 className="h-4 w-4" />}
                                                </Button>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => {
                                                        onUpdate(details.filter((_, i) => i !== idx));
                                                        setEditingRows((prev) => prev.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i)));
                                                    }}
                                                    className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </td>
                                    )}
                                </tr>
                            );
                        })}
                    </tbody>
                    <tfoot className="bg-muted/50 border-t border-border font-medium text-body-ui text-foreground">
                        <tr>
                            <td colSpan={3} className="px-4 py-4 text-right ds-case-default text-metadata-ui tracking-normal text-muted-foreground">Totais:</td>
                            <td className="px-4 py-4 text-center font-bold">
                                {details.reduce((acc, d) => acc + (Number(d.quantity) || 0), 0)}
                            </td>
                            <td className="px-4 py-4 text-right">-</td>
                            <td className="px-4 py-4 text-center">-</td>
                            <td className="px-4 py-4 text-right">-</td>
                            <td className="px-4 py-4 text-right text-body-ui font-bold text-primary">
                                {formatCurrency(grandTotal)}
                            </td>
                            {onProposalSpecsChange && <td />}
                            {isDealEditing && <td />}
                        </tr>
                    </tfoot>
                </table>
            </div>
        </div>
    );
};
