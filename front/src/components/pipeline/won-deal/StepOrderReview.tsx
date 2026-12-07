'use client';

import React from 'react';
import { RowActionsMenu } from '@/components/ui/row-actions-menu';
import { Building2, FileText, Package, Plus, Trash2, Truck, User } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import type { WonDealFormData } from './wonDealTypes';

interface StepOrderReviewProps {
    formData: WonDealFormData;
    setFormData: React.Dispatch<React.SetStateAction<WonDealFormData>>;
}

export function StepOrderReview({ formData, setFormData }: StepOrderReviewProps) {
    return (
        <div className="space-y-4 py-2">
            <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                        <FileText className="w-4 h-4 text-primary" />
                    </div>
                    <h3 className="text-body-ui font-bold text-foreground ds-case-default tracking-normal">Revisão Completa do Pedido</h3>
                </div>
                <span className="text-metadata-ui bg-primary/10 text-primary px-2 py-1 rounded-full font-bold">ESTILO PRESERVADO</span>
            </div>

            <ScrollArea className="h-[400px] pr-4">
                <div className="space-y-8 pb-4">
                    {/* SEÇÃO 1: REVENDA */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 text-primary">
                            <Building2 className="w-4 h-4" />
                            <h4 className="text-metadata-ui font-semibold ds-case-default tracking-normal">Dados da Revenda (Sua Empresa)</h4>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Razão Social</Label>
                                <Input value={formData.dealerName} onChange={(e) => setFormData({ ...formData, dealerName: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">CNPJ</Label>
                                <Input value={formData.dealerCnpj} onChange={(e) => setFormData({ ...formData, dealerCnpj: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                        </div>
                    </div>

                    <Separator />

                    {/* SEÇÃO 2: USUÁRIO FINAL */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 text-success-readable">
                            <User className="w-4 h-4" />
                            <h4 className="text-metadata-ui font-semibold ds-case-default tracking-normal">Dados do Usuário Final (Cliente)</h4>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5 col-span-2">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Razão Social / Nome</Label>
                                <Input value={formData.userName} onChange={(e) => setFormData({ ...formData, userName: e.target.value })} className="h-9 text-metadata-ui font-bold" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">CNPJ / CPF</Label>
                                <Input value={formData.userCnpj} onChange={(e) => setFormData({ ...formData, userCnpj: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Inscrição Estadual</Label>
                                <Input value={formData.userIe} onChange={(e) => setFormData({ ...formData, userIe: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5 col-span-2">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Endereço Completo</Label>
                                <Input value={formData.userAddress} onChange={(e) => setFormData({ ...formData, userAddress: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Bairro</Label>
                                <Input value={formData.userNeighborhood} onChange={(e) => setFormData({ ...formData, userNeighborhood: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">CEP</Label>
                                <Input value={formData.userZip} onChange={(e) => setFormData({ ...formData, userZip: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Cidade</Label>
                                <Input value={formData.userCity} onChange={(e) => setFormData({ ...formData, userCity: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Estado (UF)</Label>
                                <Input value={formData.userState} onChange={(e) => setFormData({ ...formData, userState: e.target.value })} className="h-9 text-metadata-ui" />
                            </div>
                        </div>

                        <div className="p-3 bg-success-subtle dark:bg-success-subtle rounded-[var(--radius-panel)] border border-success dark:border-success/30 grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Contato</Label>
                                <Input value={formData.userContact} onChange={(e) => setFormData({ ...formData, userContact: e.target.value })} className="h-8 text-metadata-ui bg-background" />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Telefone</Label>
                                <Input value={formData.userPhone} onChange={(e) => setFormData({ ...formData, userPhone: e.target.value })} className="h-8 text-metadata-ui bg-background" />
                            </div>
                            <div className="space-y-1.5 col-span-2">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">E-mail para Licenças/Faturamento</Label>
                                <Input value={formData.userEmail} onChange={(e) => setFormData({ ...formData, userEmail: e.target.value })} className="h-8 text-metadata-ui bg-background font-mono" />
                            </div>
                        </div>
                    </div>

                    <Separator />

                    {/* SEÇÃO 3: DETALHES DO PEDIDO */}
                    <div className="space-y-4">
                        <div className="flex items-center gap-2 text-warning-readable">
                            <Package className="w-4 h-4" />
                            <h4 className="text-metadata-ui font-semibold ds-case-default tracking-normal">Informações do Pedido Ingram</h4>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5 col-span-2">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Faturamento por conta de:</Label>
                                <div className="grid grid-cols-2 gap-2">
                                    <Button
                                        variant={formData.billingType === 'reseller' ? 'default' : 'outline'}
                                        size="sm"
                                        className={formData.billingType === 'reseller' ? 'bg-primary font-bold' : ''}
                                        onClick={() => setFormData({ ...formData, billingType: 'reseller' })}
                                    >
                                        Revenda
                                    </Button>
                                    <Button
                                        variant={formData.billingType === 'end_user' ? 'default' : 'outline'}
                                        size="sm"
                                        className={formData.billingType === 'end_user' ? 'bg-primary font-bold' : ''}
                                        onClick={() => setFormData({ ...formData, billingType: 'end_user' })}
                                    >
                                        Usuário Final
                                    </Button>
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">BID / Proposta Ingram</Label>
                                <Input
                                    placeholder="Ex: 3182875/1"
                                    value={formData.bidNumber}
                                    onChange={(e) => setFormData({ ...formData, bidNumber: e.target.value })}
                                    className="h-9 text-metadata-ui font-mono bg-warning-subtle dark:bg-warning-subtle border-warning dark:border-warning/50"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label className="text-metadata-ui text-muted-foreground ds-case-default font-bold">Condição de Pagamento</Label>
                                <Input
                                    placeholder="Ex: 30 DDF"
                                    value={formData.paymentTerms}
                                    onChange={(e) => setFormData({ ...formData, paymentTerms: e.target.value })}
                                    className="h-9 text-metadata-ui"
                                />
                            </div>
                        </div>
                    </div>

                    <Separator />

                    {/* SEÇÃO 4: GRADE DE PRODUTOS */}
                    <div className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-primary">
                                <Truck className="w-4 h-4" />
                                <h4 className="text-metadata-ui font-semibold ds-case-default tracking-normal">Grade de Produtos</h4>
                            </div>
                        </div>

                        <div className="space-y-2">
                            {formData.products.map((product, idx) => (
                                <div key={idx} className="grid grid-cols-6 gap-2 items-end p-2 border rounded-[var(--radius-panel)] bg-muted/30 sm:grid-cols-12">
                                    <div className="col-span-6 min-w-0 space-y-1 sm:col-span-5">
                                        <Label className="text-metadata-ui ds-case-default font-bold">Part Number / Nome</Label>
                                        <Input
                                            value={product.sku}
                                            onChange={(e) => {
                                                const next = formData.products.map((item, i) => (i === idx ? { ...item, sku: e.target.value } : item));
                                                setFormData({ ...formData, products: next });
                                            }}
                                            className="h-7 text-metadata-ui"
                                        />
                                    </div>
                                    <div className="col-span-2 space-y-1">
                                        <Label className="text-metadata-ui ds-case-default font-bold">Qtd</Label>
                                        <Input
                                            type="number"
                                            value={product.quantity}
                                            onChange={(e) => {
                                                const next = formData.products.map((item, i) => (i === idx ? { ...item, quantity: parseInt(e.target.value, 10) || 0 } : item));
                                                setFormData({ ...formData, products: next });
                                            }}
                                            className="h-7 text-metadata-ui"
                                        />
                                    </div>
                                    <div className="col-span-3 space-y-1">
                                        <Label className="text-metadata-ui ds-case-default font-bold">Preço Unit.</Label>
                                        <Input
                                            type="number"
                                            value={product.unitPrice}
                                            onChange={(e) => {
                                                const next = formData.products.map((item, i) => (i === idx ? { ...item, unitPrice: parseFloat(e.target.value) || 0 } : item));
                                                setFormData({ ...formData, products: next });
                                            }}
                                            className="h-7 text-metadata-ui"
                                        />
                                    </div>
                                    <div className="col-span-1 flex justify-end pb-1 sm:col-span-2">
                                        <RowActionsMenu
                                            label={`Ações do produto ${product.sku || idx + 1}`}
                                            actions={[
                                                {
                                                    label: 'Remover produto',
                                                    icon: Trash2,
                                                    destructive: true,
                                                    onAction: () => {
                                                        const newProducts = formData.products.filter((_, i) => i !== idx);
                                                        setFormData({ ...formData, products: newProducts });
                                                    },
                                                },
                                            ]}
                                        />
                                    </div>
                                </div>
                            ))}

                            <Button
                                variant="outline"
                                size="sm"
                                className="w-full h-8 border-dashed text-metadata-ui font-bold"
                                onClick={() => setFormData({ ...formData, products: [...formData.products, { sku: '', quantity: 1, unitPrice: 0 }] })}
                            >
                                <Plus className="w-3 h-3 mr-1" />
                                ADICIONAR PRODUTO AO PEDIDO
                            </Button>
                        </div>
                    </div>
                </div>
            </ScrollArea>

            <div className="bg-primary p-3 rounded-[var(--radius-panel)] text-white">
                <p className="text-metadata-ui leading-relaxed opacity-90">
                    <span className="font-bold ds-case-default">Aviso:</span> Ao clicar em &ldquo;Confirmar &amp; Efetivar&rdquo;, o sistema usará exatamente os dados acima para preencher o formulário oficial da Ingram. Verifique se os impostos estão embutidos conforme a regra do distribuidor.
                </p>
            </div>
        </div>
    );
}
