'use client';

import { useState, useEffect, useRef, useId } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { FormDialogContent, FormDialogHeader, FormDialogForm, FormDialogFields, FormDialogFooter } from '@/components/layout/FormDialogComposition';
import { useDialogBackgroundInert } from '@/components/ui/useDialogBackgroundInert';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { createProduct, updateProduct } from '@/api-clients/products';
import { Loader2, Server, Laptop, Cloud, Shield, Database, Layout, HardDrive, Cpu, DatabaseBackup, Archive, Network, Smartphone } from 'lucide-react';
import { ThemeInput, ThemeLabel, ThemeSectionHeader } from '@/components/ui/theme/ThemeComponents';
import { Switch } from '@/components/ui/switch';
import { type Product } from '@crm/back/contracts/product';
import { useRouter } from 'next/navigation';
import { pickCatalogProductFields } from '@crm/back/contracts/product-mutation-validation';

interface ProductFormModalProps {
    open: boolean;
    onSaved?: () => void;
    onOpenChange: (open: boolean) => void;
    product?: Product | null;
    existingBrands: string[];
    existingCategories: string[];
    existingSubcategories?: Record<string, string[]>; // subcategories already saved in the DB
    registeredManufacturers?: { id: string, name: string }[];
}

const iconOptions = [
    { label: 'Server', icon: Server, value: 'Server' },
    { label: 'Laptop', icon: Laptop, value: 'Laptop' },
    { label: 'Cloud', icon: Cloud, value: 'Cloud' },
    { label: 'Shield', icon: Shield, value: 'Shield' },
    { label: 'Database', icon: Database, value: 'Database' },
    { label: 'Layout', icon: Layout, value: 'Layout' },
    { label: 'HardDrive', icon: HardDrive, value: 'HardDrive' },
    { label: 'Cpu', icon: Cpu, value: 'Cpu' },
    { label: 'Storage', icon: DatabaseBackup, value: 'DatabaseBackup' },
    { label: 'Archive', icon: Archive, value: 'Archive' },
    { label: 'Network', icon: Network, value: 'Network' },
    { label: 'Mobile', icon: Smartphone, value: 'Smartphone' },
];

const defaultSubcategories: Record<string, string[]> = {
    'Hardware': ['Servidores', 'Storage', 'Networking', 'Dispositivos de Usuário', 'Periféricos'],
    'Software': ['Sistema Operacional', 'Banco de Dados', 'Middleware', 'Segurança', 'Aplicações'],
    'Serviço': ['Consultoria', 'Implementação', 'Suporte', 'Gerenciamento', 'Treinamento'],
    'Suporte': ['Garantia', 'Manutenção', 'Consultoria', 'Assistência Técnica', 'Atualização'],
};

export function ProductFormModal({ onSaved, open, onOpenChange, product, existingBrands, existingCategories, existingSubcategories = {}, registeredManufacturers = [] }: ProductFormModalProps) {
    const router = useRouter();
    const formId = useId();
    useDialogBackgroundInert(open);
    const [loading, setLoading] = useState(false);
    const [saveError,setSaveError]=useState<string|null>(null);
    const pending=useRef(false);
    const openedProduct=useRef<string|null>(null);
    const errorRef=useRef<HTMLParagraphElement>(null);
    useEffect(()=>{if(saveError)errorRef.current?.focus();},[saveError]);

    // Merge brands from products with manufacturers from Accounts
    const allAvailableBrands = Array.from(new Set([
        ...existingBrands,
        ...registeredManufacturers.map(m => m.name)
    ])).sort();

    // Form State
    const [formData, setFormData] = useState<Partial<Product>>({
        name: '', category: 'Hardware', subcategory: '', brand: '', description: '', sku: '', icon: 'Server',
        show_sku_on_proposal: true
    });

    // Custom Input States
    const [isCustomBrand, setIsCustomBrand] = useState(false);
    const [isCustomCategory, setIsCustomCategory] = useState(false);
    const [isCustomSubcategory, setIsCustomSubcategory] = useState(false);

    useEffect(() => {
        if(!open){openedProduct.current=null;return;}
        const key=product?.id??'create';
        if(openedProduct.current===key)return;
        openedProduct.current=key;
        setSaveError(null);
        if (product) {
            setFormData(pickCatalogProductFields(product));
            // Compare against merged list
            const allBrands = Array.from(new Set([
                ...existingBrands,
                ...registeredManufacturers.map(m => m.name)
            ]));
            setIsCustomBrand(!allBrands.includes(product.brand));
            setIsCustomCategory(!existingCategories.includes(product.category));
            // Check subcategory logic strictly if needed, usually just relying on category match
        } else {
            setFormData({
                name: '', category: 'Hardware', subcategory: '', brand: '', description: '', sku: '', icon: 'Server',
                show_sku_on_proposal: true
            });
            setIsCustomBrand(false);
            setIsCustomCategory(false);
            setIsCustomSubcategory(false);
        }
    }, [product, open, existingBrands, existingCategories, registeredManufacturers]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if(pending.current)return;
        pending.current=true;
        setLoading(true);setSaveError(null);
        try {
            const payload=pickCatalogProductFields(formData);
            const result=product?await updateProduct(product.id,payload):await createProduct(payload);
            if(result.success!==true){setSaveError(result.error||'Gravação não confirmada.');return;}
            onOpenChange(false);
            onSaved?.();
            router.refresh();
        } catch {
            setSaveError('Não foi possível salvar o produto. Revise os dados e sua permissão.');
        } finally {
            pending.current=false;setLoading(false);
        }
    };

    // Merge hardcoded defaults with subcategories already saved in the DB for the selected category
    const currentSubcategories = Array.from(new Set([
        ...(defaultSubcategories[formData.category || 'Hardware'] || []),
        ...(existingSubcategories[formData.category || ''] || []),
        // Always include the product's own subcategory (supports single-product subcategories)
        ...(formData.subcategory ? [formData.subcategory] : [])
    ])).sort();

    return (
        <Dialog open={open} onOpenChange={next=>{if(!pending.current){setSaveError(null);onOpenChange(next);}}}>
            <FormDialogContent width="wide">
                <FormDialogHeader
                    title={product ? 'Editar Produto' : 'Novo Produto'}
                    description="Gerencie as especificações técnicas do seu catálogo"
                />

                <FormDialogForm onSubmit={handleSubmit}>
                    <FormDialogFields>
                    <div className="space-y-4">
                        <ThemeSectionHeader title="Identificação" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--ds-form-dialog-field-gap)]">
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-name`}>Nome do Produto</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-name`} aria-label="Nome do Produto"
                                    value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    required
                                    placeholder="Ex: ThinkPad X1 Carbon"
                                />
                            </div>
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-sku`}>SKU / Part Number</ThemeLabel>
                                <ThemeInput
                                    id={`${formId}-sku`} aria-label="SKU / Part Number"
                                    value={formData.sku}
                                    onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                                    className="font-mono"
                                    required
                                    placeholder="Ex: 20U9001BUS"
                                />
                            </div>
                        </div>
                        <div className="flex items-center justify-between p-3 bg-muted/30 rounded-[var(--radius-panel)] border border-border/50">
                            <div className="space-y-0.5">
                                <ThemeLabel className="mb-0" htmlFor={`${formId}-show-sku`}>Exibir SKU na Proposta</ThemeLabel>
                                <p className="text-metadata-ui text-muted-foreground">O SKU/Partnumber será visível na tabela de investimentos da proposta PDF e no portal.</p>
                            </div>
                            <Switch id={`${formId}-show-sku`}
                                checked={formData.show_sku_on_proposal !== false}
                                onCheckedChange={(checked) => setFormData({ ...formData, show_sku_on_proposal: checked })}
                            />
                        </div>
                    </div>

                    <div className="space-y-4 pt-2">
                        <ThemeSectionHeader title="Classificação" iconColor="bg-stage-proposal" />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-[var(--ds-form-dialog-field-gap)]">
                            {/* Category */}
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-category`}>Categoria</ThemeLabel>
                                {isCustomCategory ? (
                                    <div className="flex flex-wrap gap-2">
                                        <ThemeInput id={`${formId}-category`}
                                            value={formData.category}
                                            onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                                            placeholder="Nova categoria..."
                                        />
                                        <Button type="button" variant="outline" size="sm" onClick={() => setIsCustomCategory(false)} className="shrink-0">Listar</Button>
                                    </div>
                                ) : (
                                    <Select
                                        value={formData.category}
                                        onValueChange={(val) => {
                                            if (val === '__NEW__') {
                                                setIsCustomCategory(true);
                                                setFormData({ ...formData, category: '' });
                                            } else {
                                                setFormData({ ...formData, category: val, subcategory: '' });
                                            }
                                        }}
                                    >
                                        <SelectTrigger id={`${formId}-category`} aria-label="Categoria" className="w-full h-[var(--ds-control-height-default)]">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent className="bg-popover border-border text-popover-foreground">
                                            {existingCategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                                            {!existingCategories.includes('Hardware') && <SelectItem value="Hardware">Hardware</SelectItem>}
                                            {!existingCategories.includes('Software') && <SelectItem value="Software">Software</SelectItem>}
                                            {!existingCategories.includes('Serviço') && <SelectItem value="Serviço">Serviço</SelectItem>}
                                            <SelectItem value="__NEW__" className="text-primary font-bold">+ Nova Categoria</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>

                            {/* Subcategory */}
                            <div className="space-y-1">
                                <ThemeLabel htmlFor={`${formId}-subcategory`}>Subcategoria</ThemeLabel>
                                {isCustomSubcategory ? (
                                    <div className="flex flex-wrap gap-2">
                                        <ThemeInput id={`${formId}-subcategory`}
                                            value={formData.subcategory}
                                            onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                                            placeholder="Nova subcategoria..."
                                        />
                                        <Button type="button" variant="outline" size="sm" onClick={() => setIsCustomSubcategory(false)} className="shrink-0">Listar</Button>
                                    </div>
                                ) : (
                                    <Select
                                        value={formData.subcategory || ''}
                                        onValueChange={(val) => {
                                            if (val === '__NEW__') {
                                                setIsCustomSubcategory(true);
                                                setFormData({ ...formData, subcategory: '' });
                                            } else {
                                                setFormData({ ...formData, subcategory: val });
                                            }
                                        }}
                                    >
                                        <SelectTrigger id={`${formId}-subcategory`} aria-label="Subcategoria" className="w-full h-[var(--ds-control-height-default)]">
                                            <SelectValue placeholder="Selecione..." />
                                        </SelectTrigger>
                                        <SelectContent className="bg-popover border-border text-popover-foreground">
                                            {currentSubcategories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                                            <SelectItem value="__NEW__" className="text-primary font-bold">+ Nova Subcategoria</SelectItem>
                                        </SelectContent>
                                    </Select>
                                )}
                            </div>
                        </div>

                        {/* Brand */}
                        <div className="space-y-1">
                            <ThemeLabel htmlFor={`${formId}-brand`}>Fabricante</ThemeLabel>
                            {isCustomBrand ? (
                                <div className="flex flex-wrap gap-2">
                                    <ThemeInput id={`${formId}-brand`}
                                        value={formData.brand}
                                        onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                                        placeholder="Novo fabricante..."
                                    />
                                    <Button type="button" variant="outline" size="sm" onClick={() => setIsCustomBrand(false)} className="shrink-0">Listar</Button>
                                </div>
                            ) : (
                                <Select
                                    value={formData.brand}
                                    onValueChange={(val) => {
                                        if (val === '__NEW__') {
                                            setIsCustomBrand(true);
                                            setFormData({ ...formData, brand: '' });
                                        } else {
                                            setFormData({ ...formData, brand: val });
                                        }
                                    }}
                                >
                                    <SelectTrigger id={`${formId}-brand`} aria-label="Fabricante" className="w-full h-[var(--ds-control-height-default)]">
                                        <SelectValue placeholder="Selecione..." />
                                    </SelectTrigger>
                                    <SelectContent className="bg-popover border-border text-popover-foreground">
                                        {allAvailableBrands.map(b => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                                        <SelectItem value="__NEW__" className="text-primary font-bold">+ Novo Fabricante</SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    </div>

                    <div className="space-y-4 pt-2">
                        <ThemeSectionHeader title="Detalhes" iconColor="bg-success" />
                        <div className="space-y-2">
                            <p id={`${formId}-icon-label`} className="ds-type-label text-muted-foreground">Ícone</p>
                            <div role="group" aria-labelledby={`${formId}-icon-label`} className="flex gap-2 flex-wrap">
                                {iconOptions.map((opt) => (
                                    <Button
                                        key={opt.value}
                                        type="button"
                                        size="icon"
                                        variant={formData.icon === opt.value ? 'default' : 'outline'}
                                        aria-label={opt.label}
                                        aria-pressed={formData.icon === opt.value}
                                        onClick={() => setFormData({ ...formData, icon: opt.value })}
                                    >
                                        <opt.icon aria-hidden="true" />
                                    </Button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-1">
                            <ThemeLabel htmlFor={`${formId}-description`}>Descrição</ThemeLabel>
                            <Textarea id={`${formId}-description`}
                                value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                className="bg-background border-border text-foreground h-24 rounded-[var(--radius-panel)] text-metadata-ui shadow-none resize-none"
                                placeholder="Descreva as principais características do produto..."
                            />
                        </div>
                    </div>

                    {saveError&&<p ref={errorRef} tabIndex={-1} role="alert" className="text-body-ui text-destructive-readable">{saveError}</p>}
                    </FormDialogFields>
                    <FormDialogFooter>
                        <Button type="button" variant="ghost" size="lg" disabled={loading} onClick={() => onOpenChange(false)}>
                            Cancelar
                        </Button>
                        <Button type="submit" disabled={loading} size="lg">
                            {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                            {product ? 'Salvar Alterações' : 'Criar Produto'}
                        </Button>
                    </FormDialogFooter>
                </FormDialogForm>
            </FormDialogContent>
        </Dialog >
    );
}
