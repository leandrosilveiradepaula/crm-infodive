import React from 'react';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import type { ProductItem, ProductFieldUpdater } from '../SortableProductRow';

interface ProductRegistrationColumnProps {
    product: ProductItem;
    isEditing: boolean;
    handleUpdateProduct: ProductFieldUpdater;
    handleInputKeyDown: (e: React.KeyboardEvent) => void;
}

export function ProductRegistrationColumn({
    product,
    isEditing,
    handleUpdateProduct,
    handleInputKeyDown,
}: ProductRegistrationColumnProps) {
    return (
        <div className="space-y-4">
            <div className="flex items-center justify-between h-6 mb-2">
                <p className="text-metadata-ui font-bold text-muted-foreground ds-case-default tracking-normal flex items-center gap-2">
                    <span className="w-1 h-1 bg-info rounded-full" />
                    Registros e Controle
                </p>
            </div>

            <div className="space-y-4 bg-muted/30 p-4 rounded-[var(--radius-panel)] border border-border">
                <div className="grid grid-cols-2 gap-3">
                    <div>
                        <label className="text-metadata-ui font-bold text-muted-foreground ds-case-default block mb-1">ID Oportunidade</label>
                        {isEditing ? (
                            <Input
                                type="text"
                                className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui text-foreground h-8"
                                placeholder="Ex: 12345678"
                                value={product.external_id || ''}
                                onChange={(e) => handleUpdateProduct(product.id, 'external_id', e.target.value)}
                                onKeyDown={handleInputKeyDown}
                            />
                        ) : (
                            <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                {product.external_id || '---'}
                            </div>
                        )}
                    </div>
                    <div>
                        <label className="text-metadata-ui font-bold text-muted-foreground ds-case-default block mb-1">Validade Reg.</label>
                        {isEditing ? (
                            <Input
                                type="date"
                                className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui text-foreground h-8"
                                value={product.expiration_date || ''}
                                onChange={(e) => handleUpdateProduct(product.id, 'expiration_date', e.target.value)}
                                onKeyDown={handleInputKeyDown}
                            />
                        ) : (
                            <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                {product.expiration_date ? new Date(product.expiration_date).toLocaleDateString('pt-BR') : '---'}
                            </div>
                        )}
                    </div>
                </div>

                <Separator className="bg-border my-2" />

                <div className="space-y-3">
                    <div className="flex items-center gap-2">
                        <input
                            type="checkbox"
                            id={`optional-mode-${product.id}`}
                            checked={product.is_optional || false}
                            disabled={!isEditing}
                            onChange={(e) => handleUpdateProduct(product.id, 'is_optional', e.target.checked)}
                            className="h-3.5 w-3.5 rounded text-warning-readable border-input bg-transparent focus:ring-offset-0 focus:ring-0"
                        />
                        <label htmlFor={`optional-mode-${product.id}`} className="text-metadata-ui font-bold text-warning-readable ds-case-default tracking-normal cursor-pointer flex items-center gap-2 select-none">
                            Item Opcional (Alternativa)
                        </label>
                    </div>

                    <Separator className="bg-border my-1" />

                    <div className="flex items-center gap-2 mb-2">
                        <input
                            type="checkbox"
                            id={`bid-mode-${product.id}`}
                            checked={product.is_bid || false}
                            disabled={!isEditing}
                            onChange={(e) => handleUpdateProduct(product.id, 'is_bid', e.target.checked)}
                            className="h-3.5 w-3.5 rounded text-primary border-input bg-transparent focus:ring-offset-0 focus:ring-0"
                        />
                        <label htmlFor={`bid-mode-${product.id}`} className="text-metadata-ui font-bold text-primary ds-case-default tracking-normal cursor-pointer flex items-center gap-2 select-none">
                            Modo BID (Preço Fixo)
                        </label>
                    </div>

                    {product.is_bid ? (
                        <div className="grid grid-cols-2 gap-3 animate-in fade-in slide-in-from-top-1 duration-200">
                            <div>
                                <label className="text-metadata-ui font-bold text-primary ds-case-default block mb-1">Número BID</label>
                                {isEditing ? (
                                    <Input
                                        type="text"
                                        className="w-full bg-background border border-primary/20 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui text-foreground h-8"
                                        placeholder="BID-001"
                                        value={product.bid_number || ''}
                                        onChange={(e) => handleUpdateProduct(product.id, 'bid_number', e.target.value)}
                                        onKeyDown={handleInputKeyDown}
                                    />
                                ) : (
                                    <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                        {product.bid_number || '---'}
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="text-metadata-ui font-bold text-primary ds-case-default block mb-1">Validade</label>
                                {isEditing ? (
                                    <Input
                                        type="date"
                                        className="w-full bg-background border border-primary/20 rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui text-foreground h-8"
                                        value={product.bid_validity || ''}
                                        onChange={(e) => handleUpdateProduct(product.id, 'bid_validity', e.target.value)}
                                        onKeyDown={handleInputKeyDown}
                                    />
                                ) : (
                                    <div className="w-full bg-background border border-input rounded-[var(--radius-panel)] px-2 py-1.5 text-metadata-ui font-bold text-foreground h-8 flex items-center">
                                        {product.bid_validity ? new Date(product.bid_validity).toLocaleDateString('pt-BR') : '---'}
                                    </div>
                                )}
                            </div>
                        </div>
                    ) : (
                        <p className="text-metadata-ui text-muted-foreground italic px-1">
                            Preço de Venda calculado via Margem.
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
