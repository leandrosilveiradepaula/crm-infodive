'use client';

import React, { useMemo, useState } from 'react';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { Edit2, Trash2, Package, ChevronDown, ChevronUp, Plus, X, Settings } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import { formatCurrency } from '@/utils/format';
import { parseBundleSubItems, type ProductSubItem } from '@/utils/productFinancialCalculations';

interface SubItemEditorProps {
    items: ProductSubItem[];
    onSave: (newItems: ProductSubItem[]) => void;
    onClose: () => void;
}

export function SubItemEditor({ items, onSave, onClose }: SubItemEditorProps) {
    const [localItems, setLocalItems] = useState<ProductSubItem[]>(items);

    const handleAddItem = () => {
        setLocalItems([...localItems, { sku: '', description: '', quantity: 1, unit_price: 0 }]);
    };

    const handleRemoveItem = (idx: number) => {
        setLocalItems(localItems.filter((_, i) => i !== idx));
    };

    const handleUpdateItem = <K extends keyof ProductSubItem>(idx: number, field: K, value: ProductSubItem[K]) => {
        setLocalItems((prev) => prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item)));
    };

    const totalCost = localItems.reduce((sum, item) => sum + item.quantity * item.unit_price, 0);

    return (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
            <div data-row-menu-scope="" className="bg-card border border-border rounded-[var(--radius-panel)] w-full max-w-2xl shadow-overlay-ui overflow-hidden flex flex-col max-h-[80vh]">
                <div className="p-5 border-b border-border flex items-center justify-between">
                    <div className="flex items-center gap-2">
                        <Settings className="h-4 w-4 text-primary" />
                        <h3 className="text-body-ui font-semibold text-foreground tracking-normal">Editor de Sub-itens / Bundle</h3>
                    </div>
                    <Button variant="ghost" size="icon" onClick={onClose} className="h-8 w-8">
                        <X className="h-4 w-4" />
                    </Button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-muted/30">
                    {localItems.map((item, idx) => (
                        <div key={idx} className="bg-card border border-border rounded-[var(--radius-panel)] p-4 flex gap-3 items-start group hover:border-primary/50 transition-colors shadow-control-ui">
                            <div className="grid grid-cols-12 gap-3 flex-1">
                                <div className="col-span-3">
                                    <label className="text-metadata-ui font-medium text-muted-foreground ds-case-default tracking-normal block mb-1.5">SKU</label>
                                    <input
                                        type="text"
                                        value={item.sku}
                                        onChange={(e) => handleUpdateItem(idx, 'sku', e.target.value)}
                                        className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-primary ds-type-control ds-control-code"
                                        placeholder="SKU"
                                    />
                                </div>
                                <div className="col-span-12 md:col-span-5">
                                    <label className="text-metadata-ui font-medium text-muted-foreground ds-case-default tracking-normal block mb-1.5">Descrição</label>
                                    <input
                                        type="text"
                                        value={item.description}
                                        onChange={(e) => handleUpdateItem(idx, 'description', e.target.value)}
                                        className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-primary ds-type-control"
                                        placeholder="Nome do componente"
                                    />
                                </div>
                                <div className="col-span-6 md:col-span-2">
                                    <label className="text-metadata-ui font-medium text-muted-foreground ds-case-default tracking-normal block mb-1.5">Qtd</label>
                                    <input
                                        type="number"
                                        value={item.quantity}
                                        onChange={(e) => handleUpdateItem(idx, 'quantity', Number(e.target.value))}
                                        className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-2 text-foreground outline-none focus:ring-1 focus:ring-primary text-center ds-type-control"
                                    />
                                </div>
                                <div className="col-span-6 md:col-span-2">
                                    <label className="text-metadata-ui font-medium text-muted-foreground ds-case-default tracking-normal block mb-1.5">Custo Unit</label>
                                    <ThemeCurrencyInput
                                        value={item.unit_price}
                                        onChange={(e) => handleUpdateItem(idx, 'unit_price', Number(e.target.value))}
                                        className="w-full bg-background border border-input rounded-[var(--radius-control)] px-3 py-2 text-metadata-ui text-foreground outline-none focus:ring-1 focus:ring-primary text-right"
                                    />
                                </div>
                            </div>
                            <div className="mt-6 shrink-0">
                                <RowActionsMenu
                                    label={`Ações do subitem ${item.sku || item.description || idx + 1}`}
                                    actions={[
                                        { label: 'Remover subitem', icon: Trash2, destructive: true, onAction: () => handleRemoveItem(idx) },
                                    ]}
                                />
                            </div>
                        </div>
                    ))}

                    <Button
                        variant="outline"
                        onClick={handleAddItem}
                        className="w-full py-6 border-dashed border-2 flex items-center justify-center gap-2 text-muted-foreground hover:text-primary hover:border-primary/50 hover:bg-primary/5 transition-all group h-auto"
                    >
                        <Plus className="h-4 w-4 group-hover:scale-110 transition-transform" />
                        <span className="text-metadata-ui font-bold ds-case-default tracking-normal">Adicionar Item ao Bundle</span>
                    </Button>
                </div>

                <div className="p-5 border-t border-border bg-muted/10 flex items-center justify-between">
                    <div>
                        <p className="text-metadata-ui text-muted-foreground font-bold ds-case-default tracking-normal">Custo Total Consolidado</p>
                        <p className="text-section-title font-bold text-primary">{formatCurrency(totalCost)}</p>
                    </div>
                    <div className="flex gap-3">
                        <Button variant="outline" onClick={onClose} size="sm">Cancelar</Button>
                        <Button onClick={() => onSave(localItems)} size="sm">Salvar Alterações</Button>
                    </div>
                </div>
            </div>
        </div>
    );
}

interface BundleRendererProps {
    jsonString: string;
    isEditingEnabled: boolean;
    onUpdate?: (newJson: string) => void;
}

export function BundleRenderer({ jsonString, isEditingEnabled, onUpdate }: BundleRendererProps) {
    const [expanded, setExpanded] = useState(false);
    const [isEditing, setIsEditing] = useState(false);

    const items = useMemo(() => parseBundleSubItems(jsonString), [jsonString]);

    if (!items) {
        return <p className="text-metadata-ui text-muted-foreground font-medium">{jsonString}</p>;
    }

    return (
        <div className="space-y-2">
            <div className="flex items-center gap-3">
                <button
                    onClick={() => setExpanded(!expanded)}
                    className="flex items-center gap-2 text-metadata-ui font-bold text-primary hover:text-primary/80 transition-colors"
                >
                    <Package className="h-3.5 w-3.5" />
                    <span>Bundle com {items.length} itens</span>
                    {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                </button>

                {isEditingEnabled && (
                    <button
                        onClick={(e) => {
                            e.stopPropagation();
                            setIsEditing(true);
                        }}
                        className="p-1 hover:bg-primary/10 text-muted-foreground hover:text-primary rounded-[var(--radius-control)] transition-colors"
                        title="Editar composição do bundle"
                    >
                        <Edit2 className="h-3 w-3" />
                    </button>
                )}
            </div>

            {expanded && (
                <div className="pl-2 border-l-2 border-border space-y-1">
                    {items.map((item, idx) => (
                        <div key={idx} className="text-metadata-ui text-muted-foreground flex justify-between gap-4">
                            <span className="flex-1 truncate">{item.quantity}x {item.description}</span>
                            <span className="font-mono text-muted-foreground/70">{item.sku}</span>
                        </div>
                    ))}
                </div>
            )}

            {isEditing && (
                <SubItemEditor
                    items={items}
                    onClose={() => setIsEditing(false)}
                    onSave={(newItems) => {
                        onUpdate?.(JSON.stringify(newItems));
                        setIsEditing(false);
                    }}
                />
            )}
        </div>
    );
}
