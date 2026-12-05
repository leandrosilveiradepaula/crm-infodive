import React from 'react';
import { NativeSelect } from '@/components/ui/native-select';
import { Input } from '@/components/ui/input';
import {
    buildDistributorCnpjOptions,
    type DistributorAccountLike,
} from '@/utils/productFinancialCalculations';
import type { ProductItem, ProductFieldUpdater } from '../SortableProductRow';

interface ProductSourcingColumnProps {
    product: ProductItem;
    isEditing: boolean;
    distributors: DistributorAccountLike[];
    handleUpdateProduct: ProductFieldUpdater;
    handleInputKeyDown: (e: React.KeyboardEvent) => void;
}

const DEFAULT_CATEGORIES = ['Hardware', 'Software', 'Licenciamento', 'Serviço', 'Produto'];

export function ProductSourcingColumn({
    product,
    isEditing,
    distributors,
    handleUpdateProduct,
    handleInputKeyDown,
}: ProductSourcingColumnProps) {
    const selectedDist = distributors.find((d) => d.id === product.distributor_id);
    const cnpjOptions = buildDistributorCnpjOptions(selectedDist);
    const categoryOptions =
        product.category && !DEFAULT_CATEGORIES.includes(product.category)
            ? [...DEFAULT_CATEGORIES, product.category]
            : DEFAULT_CATEGORIES;

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between h-6 mb-2">
                <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal flex items-center gap-2">
                    <span className="w-1 h-1 bg-primary rounded-full" />
                    Origem e Classificação
                </p>
            </div>

            <div className="space-y-4 bg-muted/30 p-4 rounded-[var(--radius-panel)] border border-border">
                <div>
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5">Categoria</p>
                    {isEditing ? (
                        <NativeSelect
                            className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none h-8 ds-type-control"
                            value={product.category || ''}
                            onChange={(e) => handleUpdateProduct(product.id, 'category', e.target.value)}
                        >
                            <option value="">Selecione...</option>
                            {categoryOptions.map((cat) => (
                                <option key={cat} value={cat}>{cat}</option>
                            ))}
                        </NativeSelect>
                    ) : (
                        <span className={`px-2 py-1.5 rounded-[var(--radius-panel)] text-metadata-ui font-bold border block w-full truncate h-8 flex items-center ${product.category
                            ? 'bg-background text-foreground border-input'
                            : 'bg-warning-subtle text-warning-readable border-warning/20'
                            }`}>
                            {product.category || 'Indefinida'}
                        </span>
                    )}
                </div>

                <div>
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5">Etiqueta Personalizada</p>
                    {isEditing ? (
                        <Input
                            type="text"
                            className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui text-foreground h-8"
                            placeholder="Ex: Licença Anual"
                            value={product.custom_label || ''}
                            onChange={(e) => handleUpdateProduct(product.id, 'custom_label', e.target.value)}
                            onKeyDown={handleInputKeyDown}
                        />
                    ) : (
                        <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                            {product.custom_label || '---'}
                        </div>
                    )}
                </div>

                <div>
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5">Distribuidor</p>
                    {isEditing ? (
                        <NativeSelect
                            className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none truncate h-8 ds-type-control"
                            value={product.distributor_id || ''}
                            onChange={(e) => handleUpdateProduct(product.id, 'distributor_id', e.target.value)}
                        >
                            <option value="">Selecione...</option>
                            {distributors.map((d) => (
                                <option key={d.id} value={d.id}>{d.name}</option>
                            ))}
                        </NativeSelect>
                    ) : (
                        <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-muted-foreground truncate h-8 flex items-center">
                            {selectedDist?.name || '---'}
                        </div>
                    )}
                </div>

                {product.distributor_id && (
                    <div className="animate-in fade-in slide-in-from-top-1 duration-200">
                        <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5">CNPJ de Faturamento</p>
                        {isEditing ? (
                            <NativeSelect
                                className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-foreground focus:ring-1 focus:ring-primary outline-none truncate h-8 ds-type-control"
                                value={product.distributor_cnpj || ''}
                                onChange={(e) => handleUpdateProduct(product.id, 'distributor_cnpj', e.target.value)}
                            >
                                <option value="">Selecione o CNPJ...</option>
                                {cnpjOptions.map((opt, idx) => (
                                    <option key={idx} value={opt.value}>{opt.label}</option>
                                ))}
                            </NativeSelect>
                        ) : (
                            <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-muted-foreground truncate h-8 flex items-center">
                                {product.distributor_cnpj || '---'}
                            </div>
                        )}
                    </div>
                )}

                <div>
                    <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal mb-1.5">Tipo de Faturamento</p>
                    {isEditing ? (
                        <NativeSelect
                            className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-3 py-2 text-foreground focus:ring-1 focus:ring-primary outline-none h-[34px] ds-type-control"
                            value={product.billing_type || 'indirect'}
                            onChange={(e) => handleUpdateProduct(product.id, 'billing_type', e.target.value)}
                        >
                            <option value="direct">Revenda (Infodive)</option>
                            <option value="indirect">Direto (Distribuidor)</option>
                        </NativeSelect>
                    ) : (
                        <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-3 py-2 text-metadata-ui font-bold text-muted-foreground h-[34px] flex items-center">
                            {product.billing_type === 'indirect' ? 'Direto (Distribuidor)' : 'Revenda (Infodive)'}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
