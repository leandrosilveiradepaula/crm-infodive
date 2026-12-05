import React from 'react';
import { DollarSign, Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { NativeSelect } from '@/components/ui/native-select';
import { ThemeCurrencyInput } from '@/components/ui/theme/ThemeComponents';
import type { ProductItem, ProductFieldUpdater } from '../SortableProductRow';
import { hasValidPresentInUsdExchangeRate } from './presentInUsd';

interface ProductPricingColumnProps {
    product: ProductItem;
    isEditing: boolean;
    onEnableEdit: () => void;
    handleUpdateProduct: ProductFieldUpdater;
    handleInputKeyDown: (e: React.KeyboardEvent) => void;
}

export function ProductPricingColumn({
    product,
    isEditing,
    onEnableEdit,
    handleUpdateProduct,
    handleInputKeyDown,
}: ProductPricingColumnProps) {
    const canPresentInUsd = product.is_usd === true && hasValidPresentInUsdExchangeRate(product);

    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between h-6 mb-2">
                <p className="text-metadata-ui font-bold text-success-readable ds-case-default tracking-normal flex items-center gap-2">
                    <span className="w-1 h-1 bg-success rounded-full" />
                    Precificação e Custos
                </p>
                {!isEditing && (
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={onEnableEdit}
                        className="h-6 px-2 text-metadata-ui font-bold ds-case-default tracking-normal text-primary hover:text-primary-foreground hover:bg-primary"
                    >
                        <Edit2 className="h-3 w-3 mr-1" />
                        Editar
                    </Button>
                )}
            </div>

            <div className="space-y-4 bg-success-subtle p-4 rounded-[var(--radius-panel)] border border-success/10 relative overflow-hidden">
                <div className="flex items-center gap-2 mb-2">
                    <input
                        type="checkbox"
                        id={`usd-mode-${product.id}`}
                        checked={product.is_usd || false}
                        disabled={!isEditing}
                        onChange={(e) => handleUpdateProduct(product.id, 'is_usd', e.target.checked)}
                        className="h-3.5 w-3.5 rounded text-success-readable border-success/30 bg-transparent focus:ring-offset-0 focus:ring-0"
                    />
                    <label htmlFor={`usd-mode-${product.id}`} className="text-metadata-ui font-bold text-success-readable ds-case-default tracking-normal cursor-pointer flex items-center gap-2 select-none">
                        Custo em Dólar (USD)
                        <DollarSign className="h-3 w-3" />
                    </label>
                </div>

                {product.is_usd && (
                    <div className="space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label htmlFor={`usd-cost-${product.id}`} className="text-metadata-ui font-bold text-success-readable ds-case-default block mb-1">Custo USD</label>
                                {isEditing ? (
                                    <Input
                                        type="number"
                                        className="w-full bg-background border border-success/30 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground focus:ring-1 focus:ring-success outline-none h-8"
                                        id={`usd-cost-${product.id}`}
                                        min="0"
                                        step="0.01"
                                        value={product.usd_cost ?? ''}
                                        onChange={(e) => handleUpdateProduct(product.id, 'usd_cost', e.target.value === '' ? null : e.target.valueAsNumber)}
                                        onFocus={(e) => e.target.select()}
                                    />
                                ) : (
                                    <div className="w-full bg-background/50 border border-success/10 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-success-readable h-8 flex items-center">
                                        US$ {product.usd_cost?.toLocaleString('en-US')}
                                    </div>
                                )}
                            </div>
                            <div>
                                <label htmlFor={`usd-rate-${product.id}`} className="text-metadata-ui font-bold text-success-readable ds-case-default block mb-1">PTAX</label>
                                {isEditing ? (
                                    <Input
                                        type="number"
                                        step="0.0001"
                                        className="w-full bg-background border border-success/30 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground focus:ring-1 focus:ring-success outline-none h-8"
                                        id={`usd-rate-${product.id}`}
                                        min="0.0001"
                                        value={product.exchange_rate ?? ''}
                                        onChange={(e) => handleUpdateProduct(product.id, 'exchange_rate', e.target.value === '' ? null : e.target.valueAsNumber)}
                                        onFocus={(e) => e.target.select()}
                                    />
                                ) : (
                                    <div className="w-full bg-background/50 border border-success/10 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-success-readable h-8 flex items-center">
                                        {product.exchange_rate?.toFixed(4)}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="space-y-1">
                            <div className="flex items-center gap-2">
                                <input
                                    type="checkbox"
                                    id={`present-usd-${product.id}`}
                                    checked={canPresentInUsd && product.present_in_usd === true}
                                    disabled={!isEditing || !canPresentInUsd}
                                    onChange={(e) => handleUpdateProduct(product.id, 'present_in_usd', e.target.checked)}
                                    className="h-3.5 w-3.5 rounded text-success-readable border-success/30 bg-transparent focus:ring-offset-0 focus:ring-0 disabled:opacity-50"
                                />
                                <label htmlFor={`present-usd-${product.id}`} className="text-metadata-ui font-bold text-success-readable ds-case-default tracking-normal cursor-pointer select-none">
                                    Apresentar em USD
                                </label>
                            </div>
                            <p className="text-metadata-ui text-success-readable font-medium">
                                Exibe este produto em dólar na proposta.
                            </p>
                            {!canPresentInUsd && (
                                <p className="text-metadata-ui text-warning-readable font-bold">
                                    Informe uma taxa de câmbio válida. O custo e o preço em reais não serão recalculados sem os dados de conversão.
                                </p>
                            )}
                        </div>
                    </div>
                )}

                <Separator className="bg-success-subtle my-2" />

                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="text-metadata-ui font-bold text-success-readable ds-case-default block mb-1">
                            {product.is_usd ? 'Custo (R$)' : product.is_bid ? 'Preço Venda (R$)' : 'Custo (R$)'}
                        </label>
                        {isEditing ? (
                            <ThemeCurrencyInput
                                className={`w-full bg-background border ${product.is_usd ? 'border-success/30 text-success-readable' : 'border-input text-foreground'} rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold focus:ring-1 focus:ring-primary outline-none disabled:opacity-70 disabled:cursor-not-allowed h-8 pl-8 text-left`}
                                value={(product.is_bid ? product.unit_price : product.cost) || 0}
                                onChange={(e) => handleUpdateProduct(product.id, product.is_bid ? 'unit_price' : 'cost', Number(e.target.value))}
                                onKeyDown={handleInputKeyDown}
                                disabled={product.is_usd || false}
                            />
                        ) : (
                            <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                R$ {product.is_bid ? product.unit_price?.toLocaleString('pt-BR') : product.cost?.toLocaleString('pt-BR')}
                            </div>
                        )}
                    </div>
                    <div>
                        <label className="text-metadata-ui font-bold text-success-readable ds-case-default block mb-1">Margem (%)</label>
                        {isEditing ? (
                            <Input
                                type="number"
                                className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground focus:ring-1 focus:ring-primary outline-none h-8"
                                value={product.margin ?? ''}
                                onChange={(e) => handleUpdateProduct(product.id, 'margin', e.target.value === '' ? undefined : Number(e.target.value))}
                                onKeyDown={handleInputKeyDown}
                                onFocus={(e) => e.target.select()}
                            />
                        ) : (
                            <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-semibold text-primary h-8 flex items-center">
                                {product.margin || 0}%
                            </div>
                        )}
                    </div>
                </div>

                <Separator className="bg-success-subtle my-2" />

                <div className="bg-warning-subtle border border-warning/10 rounded-[var(--radius-panel)] p-3 space-y-3">
                    <div className="flex items-center gap-2 mb-1">
                        <div className="w-1.5 h-1.5 bg-warning rounded-full animate-pulse" />
                        <p className="text-metadata-ui font-bold text-warning-readable ds-case-default tracking-normal">Duração do Contrato</p>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="text-metadata-ui font-bold text-warning-readable ds-case-default block mb-1">Duração (Qtd)</label>
                            {isEditing ? (
                                <Input
                                    type="number"
                                    className="w-full bg-background border-warning/20 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground focus:ring-1 focus:ring-warning outline-none h-8"
                                    value={product.duration ?? ''}
                                    onChange={(e) => handleUpdateProduct(product.id, 'duration', e.target.value === '' ? null : Number(e.target.value))}
                                    onKeyDown={handleInputKeyDown}
                                    placeholder="Ex: 3"
                                />
                            ) : (
                                <div className="w-full bg-background border-warning/10 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                    {product.duration || '---'}
                                </div>
                            )}
                        </div>
                        <div>
                            <label className="text-metadata-ui font-bold text-warning-readable ds-case-default block mb-1">Período</label>
                            {isEditing ? (
                                <NativeSelect
                                    className="w-full bg-background border-warning/20 rounded-[var(--radius-panel)] px-2 py-0 text-foreground focus:ring-1 focus:ring-warning outline-none h-8 ds-type-control"
                                    value={product.duration_unit || ''}
                                    onChange={(e) => handleUpdateProduct(product.id, 'duration_unit', e.target.value || null)}
                                >
                                    <option value="">Nenhum</option>
                                    <option value="meses">Meses</option>
                                    <option value="anos">Anos</option>
                                </NativeSelect>
                            ) : (
                                <div className="w-full bg-background border-warning/10 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center capitalize">
                                    {product.duration_unit || '---'}
                                </div>
                            )}
                        </div>
                    </div>
                    {isEditing && !product.duration && (
                        <p className="text-metadata-ui text-warning-readable italic font-medium">Preencha aqui para exibir a validade na proposta.</p>
                    )}
                </div>
            </div>
        </div>
    );
}
