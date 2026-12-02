'use client';

import { useState } from 'react';
import { type Product } from '@/types/product';
import { ProductCard } from '@/components/products/ProductCard';
import { ProductsTable } from '@/components/products/ProductsTable';
import { Button } from '@/components/ui/button';
import { ThemeInput, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { Plus, Search, Package, Layers, Shield, Tag } from 'lucide-react';
import { deleteProduct, duplicateProduct } from '@/app/(dashboard)/products/actions';
import { useRouter } from 'next/navigation';
import { ProductFormModal } from '@/components/products/ProductFormModal';
import { ViewToggle, type ViewMode } from '@/components/ui/ViewToggle';
import { usePermissions } from '@/hooks/usePermissions';
import { PageHeader } from '@/components/layout/PageHeader';
import { StatsGrid, type StatItem } from '@/components/layout/StatsGrid';
import { FilterBar } from '@/components/layout/FilterBar';
import { DirectoryResults } from '@/components/layout/DirectoryResults';
import { WorkspaceFrame, DirectoryCardGrid } from '@/components/layout/WorkspaceComposition';
import { PremiumEmptyState } from '@/components/ui/PremiumEmptyState';

interface ProductsClientPageProps {
    initialProducts: Product[];
    manufacturers: { id: string, name: string }[];
}

export default function ProductsClientPage({ initialProducts, manufacturers }: ProductsClientPageProps) {
    const router = useRouter();
    const {can}=usePermissions();
    const [mutationError,setMutationError]=useState<string|null>(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterBrand, setFilterBrand] = useState('all');
    const [filterCategory, setFilterCategory] = useState('all');
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [view, setView] = useState<ViewMode>('list');

    const filteredProducts = initialProducts.filter(p => {
        const matchesSearch = (p.name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (p.sku || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
            (p.brand || '').toLowerCase().includes(searchTerm.toLowerCase());
        const matchesBrand = filterBrand === 'all' || p.brand === filterBrand;
        const matchesCategory = filterCategory === 'all' || p.category === filterCategory;
        return matchesSearch && matchesBrand && matchesCategory;
    });

    const existingBrands = Array.from(new Set(initialProducts.map(p => p.brand).filter(Boolean))).sort();
    const existingCategories = Array.from(new Set(initialProducts.map(p => p.category).filter(Boolean))).sort();

    // Build a map of category -> unique subcategories already saved in the DB
    const existingSubcategories: Record<string, string[]> = {};
    initialProducts.forEach(p => {
        if (p.category && p.subcategory) {
            if (!existingSubcategories[p.category]) existingSubcategories[p.category] = [];
            if (!existingSubcategories[p.category].includes(p.subcategory)) {
                existingSubcategories[p.category].push(p.subcategory);
            }
        }
    });

    const handleDelete = async (id: string) => {
        if(!can('products:delete')||!confirm('Tem certeza que deseja excluir este produto?'))return;
        setMutationError(null);
        try {
            const result=await deleteProduct(id);
            if(result.success!==true){setMutationError(result.error||'Exclusão não confirmada.');return;}
            router.refresh();
        } catch {setMutationError('Não foi possível excluir o produto.');}
    };

    const handleDuplicate = async (product: Product) => {
        if(!can('products:create'))return;
        setMutationError(null);
        try {
            const result=await duplicateProduct(product.id);
            if(result.success!==true){setMutationError(result.error||'Duplicação não confirmada.');return;}
            router.refresh();
        }catch{setMutationError('Não foi possível duplicar o produto.');}
    };

    const handleEdit = (product: Product) => {
        if(!can('products:edit'))return;
        setEditingProduct(product);
        setIsModalOpen(true);
    };

    const handleCreate = () => {
        if(!can('products:create'))return;
        setEditingProduct(null);
        setIsModalOpen(true);
    };
    
    const stats: StatItem[] = [
        {
            label: "Total no Catálogo",
            value: initialProducts.length,
            description: "Itens cadastrados",
            icon: Package,
            color: "text-primary",
            gradient: "from-primary/5 to-white dark:from-primary/10",
            border: "border-primary/10"
        },
        {
            label: "Categorias",
            value: existingCategories.length,
            description: "Segmentação técnica",
            icon: Layers,
            color: "text-info dark:text-info",
            gradient: "from-info-subtle to-white dark:from-info/20",
            border: "border-info dark:border-info/50"
        },
        {
            label: "Fabricantes",
            value: existingBrands.length,
            description: "Marcas e Vendors",
            icon: Shield,
            color: "text-success-readable dark:text-success-readable",
            gradient: "from-success-subtle to-white dark:from-success/20",
            border: "border-success dark:border-success/50"
        },
        {
            label: "Média p/ Cat.",
            value: existingCategories.length > 0 
                ? (initialProducts.length / existingCategories.length).toFixed(1) 
                : '0.0',
            description: "Produtos por categoria",
            icon: Tag,
            color: "text-warning-readable dark:text-warning-readable",
            gradient: "from-warning-subtle to-white dark:from-warning/20",
            border: "border-warning dark:border-warning/50"
        }
    ];

    return (
        <WorkspaceFrame>
            {/* Header */}
            <PageHeader 
                title="Catálogo de Produtos" 
                description="Gerencie o portfólio de hardware, software e serviços."
            >
                <div className="flex flex-wrap gap-2">
                    {can('products:create')&&<Button size="lg" onClick={handleCreate}>
                        <Plus />
                        Novo Produto
                    </Button>}
                </div>
            </PageHeader>
            
            {mutationError&&<p role="alert" className="text-body-ui text-destructive-readable">{mutationError}</p>}
            <StatsGrid items={stats} density="directory" />
            
            <FilterBar density="directory">
                <div className="ds-directory-search relative group">
                    <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
                    <ThemeInput
                        aria-label="Buscar produtos"
                        placeholder="Buscar por nome, SKU ou fabricante..."
                        className="h-10 w-full pl-11"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="ds-directory-filter-controls">
                    <ThemeSelect
                        aria-label="Filtrar produtos por marca"
                        value={filterBrand}
                        onChange={e => setFilterBrand(e.target.value)}
                        className="h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none"
                    >
                        <option value="all">Marca: Todas</option>
                        {existingBrands.map(brand => (
                            <option key={brand} value={brand || ''}>{brand}</option>
                        ))}
                    </ThemeSelect>

                    <ThemeSelect
                        aria-label="Filtrar produtos por categoria"
                        value={filterCategory}
                        onChange={e => setFilterCategory(e.target.value)}
                        className="h-10 min-w-0 flex-1 basis-[8rem] md:w-auto md:flex-none"
                    >
                        <option value="all">Categoria: Todas</option>
                        {existingCategories.map(cat => (
                            <option key={cat} value={cat || ''}>{cat}</option>
                        ))}
                    </ThemeSelect>

                    <ViewToggle view={view} onViewChange={setView} />
                </div>
            </FilterBar>

            {/* Grid / Table */}
            <DirectoryResults
                shown={filteredProducts.length}
                total={initialProducts.length}
                hasFilters={searchTerm !== '' || filterBrand !== 'all' || filterCategory !== 'all'}
                onReset={() => { setSearchTerm(''); setFilterBrand('all'); setFilterCategory('all'); }}
                resetLabel="Limpar filtros de produtos"
            />

            {filteredProducts.length > 0 && (view === 'cards' ? (
                <DirectoryCardGrid>
                    {filteredProducts.map(product => (
                        <ProductCard
                            key={product.id}
                            product={product}
                            onEdit={can('products:edit')?handleEdit:undefined}
                            onDelete={can('products:delete')?handleDelete:undefined}
                            onDuplicate={can('products:create')?handleDuplicate:undefined}
                        />
                    ))}
                </DirectoryCardGrid>
            ) : (
                <ProductsTable
                    products={filteredProducts}
                    onEdit={can('products:edit')?handleEdit:undefined}
                    onDelete={can('products:delete')?handleDelete:undefined}
                    onDuplicate={can('products:create')?handleDuplicate:undefined}
                />
            ))}

            {filteredProducts.length === 0 && (
                <PremiumEmptyState
                    icon={Package}
                    title="Nenhum produto encontrado"
                    description="Não encontramos produtos com os filtros aplicados. Tente ajustar sua busca."
                    variant="default"
                />
            )}

            <ProductFormModal
                open={isModalOpen}
                onOpenChange={setIsModalOpen}
                product={editingProduct}
                existingBrands={existingBrands}
                existingCategories={existingCategories}
                existingSubcategories={existingSubcategories}
                registeredManufacturers={manufacturers}
            />
        </WorkspaceFrame>
    );
}
