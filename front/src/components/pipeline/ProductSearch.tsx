
import { NativeSelect } from "@/components/ui/native-select";
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import type React from 'react';
import {
    Search, Loader2, X, Filter, Package, Database, AlertCircle,
    Server, HardDrive, Cpu, Cloud, Network, Wifi, Monitor, Laptop, Smartphone, Tablet,
    Cable, Router, Shield, FileKey, FileCode, MemoryStick, Disc, Keyboard, Mouse, DatabaseBackup, Archive
} from 'lucide-react';
import { useProducts } from '@/hooks/useProducts';
import type { Product } from '@/types/product';
import { motion, AnimatePresence } from 'framer-motion';

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
    Server, Database, HardDrive, Cpu, Cloud, Network, Wifi, Monitor, Laptop, Smartphone, Tablet,
    Cable, Router, Shield, FileKey, FileCode, Package, MemoryStick, Disc, Keyboard, Mouse, DatabaseBackup, Archive
};

interface ProductSearchProps {
    onSelect: (product: Product) => void;
}

export const ProductSearch = ({ onSelect }: ProductSearchProps) => {
    const { products, loading, error,retry } = useProducts();
    const [searchTerm, setSearchTerm] = useState('');
    const [debouncedSearch, setDebouncedSearch] = useState('');
    const [showDropdown, setShowDropdown] = useState(false);
    const [categoryFilter, setCategoryFilter] = useState<string>('all');
    const [brandFilter, setBrandFilter] = useState<string>('all');
    const [showFilters, setShowFilters] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState(0);
    const wrapperRef = useRef<HTMLDivElement>(null);
    // Debounce search term
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedSearch(searchTerm);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    const categories = useMemo(() => {
        const unique = Array.from(new Set(products.map(p => p.category).filter(Boolean)));
        return ['all', ...unique.sort()];
    }, [products]);

    const brands = useMemo(() => {
        const unique = Array.from(new Set(products.map(p => p.brand).filter(Boolean)));
        return ['all', ...unique.sort()];
    }, [products]);

    const matchingProducts = useMemo(() => {
        let filtered = products;

        if (categoryFilter !== 'all') {
            filtered = filtered.filter(p => p.category === categoryFilter);
        }

        if (brandFilter !== 'all') {
            filtered = filtered.filter(p => p.brand === brandFilter);
        }

        if (debouncedSearch.trim()) {
            const lowerTerm = debouncedSearch.toLowerCase();
            filtered = filtered.filter(p =>
                (p.name || '').toLowerCase().includes(lowerTerm) ||
                (p.sku || '').toLowerCase().includes(lowerTerm) ||
                (p.brand || '').toLowerCase().includes(lowerTerm) ||
                (p.category || '').toLowerCase().includes(lowerTerm) ||
                (p.subcategory && p.subcategory.toLowerCase().includes(lowerTerm)) ||
                (p.description && p.description.toLowerCase().includes(lowerTerm))
            );
        }

        return filtered;
    }, [debouncedSearch, categoryFilter, brandFilter, products]);
    const filteredProducts=useMemo(()=>matchingProducts.slice(0,10),[matchingProducts]);
    const activeIndex = selectedIndex < filteredProducts.length ? selectedIndex : 0;

    const handleSelect = useCallback((product: Product) => {
        onSelect(product);
        setSearchTerm('');
        setDebouncedSearch('');
        setShowDropdown(false);
        setCategoryFilter('all');
        setBrandFilter('all');
        setSelectedIndex(0);
    }, [onSelect]);

    const handleClearSearch = () => {
        setSearchTerm('');
        setDebouncedSearch('');
        setCategoryFilter('all');
        setBrandFilter('all');
        setSelectedIndex(0);
    };

    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!showDropdown || filteredProducts.length === 0 || !(e.target instanceof HTMLInputElement) || !wrapperRef.current?.contains(e.target) || e.isComposing) return;

            switch (e.key) {
                case 'ArrowDown':
                    e.preventDefault();
                    setSelectedIndex(prev =>
                        prev < filteredProducts.length - 1 ? prev + 1 : prev
                    );
                    break;
                case 'ArrowUp':
                    e.preventDefault();
                    setSelectedIndex(prev => prev > 0 ? prev - 1 : prev);
                    break;
                case 'Enter':
                    e.preventDefault();
                    if (filteredProducts[activeIndex]) {
                        handleSelect(filteredProducts[activeIndex]);
                    }
                    break;
                case 'Escape':
                    e.preventDefault();
                    setShowDropdown(false);
                    break;
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, [showDropdown, filteredProducts, activeIndex, handleSelect]);

    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setShowDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const highlightMatch = (text: string, search: string) => {
        if (!search.trim()) return text;
        const literal=search.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        const parts = text.split(new RegExp(`(${literal})`, 'gi'));
        return parts.map((part, i) =>
            part.toLowerCase() === search.toLowerCase() ?
                <span key={i} className="bg-primary/30 text-primary font-semibold px-0.5 rounded-[var(--radius-control)]">{part}</span> : part
        );
    };

    const hasActiveFilters = categoryFilter !== 'all' || brandFilter !== 'all' || searchTerm.trim();

    return (
        <div ref={wrapperRef} className="relative w-full">
            <div className="relative group">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none">
                    {loading ? (
                        <Loader2 className="h-4 w-4 text-primary animate-spin" />
                    ) : (
                        <Search className={`h-4 w-4 transition-colors ${searchTerm ? 'text-primary' : 'text-muted-foreground'}`} />
                    )}
                </div>
                <input
                    type="text"
                    className="w-full pl-11 pr-32 py-3 bg-muted/50 border border-border rounded-[var(--radius-panel)] text-foreground placeholder-muted-foreground focus:border-primary/50 focus:ring-4 focus:ring-primary/10 outline-none transition-all shadow-card-ui ds-type-control"
                    aria-label="Pesquisar catálogo"
                    placeholder="Pesquisar catálogo..."
                    value={searchTerm}
                    onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setSelectedIndex(0);
                        setShowDropdown(true);
                    }}
                    onFocus={() => setShowDropdown(true)}
                />
                <div className="absolute inset-y-0 right-0 flex items-center gap-1.5 pr-3">
                    {hasActiveFilters && (
                        <button
                            type="button" aria-label="Limpar busca do catálogo"
                            onClick={handleClearSearch}
                            className="p-1.5 hover:bg-muted rounded-[var(--radius-panel)] transition-colors text-muted-foreground hover:text-foreground"
                        >
                            <X className="h-4 w-4" />
                        </button>
                    )}
                    <button
                        type="button" aria-expanded={showFilters}
                        onClick={() => setShowFilters(!showFilters)}
                        className={`
                            flex items-center gap-2 h-8 px-2.5 rounded-[var(--radius-panel)] transition-all border text-metadata-ui font-semibold ds-case-default tracking-normal
                            ${showFilters
                                ? 'bg-primary border-primary/50 text-white shadow-card-ui shadow-primary/20'
                                : 'bg-muted/50 border-border text-muted-foreground hover:text-foreground hover:bg-muted'
                            }
                        `}
                    >
                        <Filter className="h-3 w-3" />
                        <span>Filtros</span>
                    </button>
                </div>
            </div>

            <AnimatePresence>
                {showFilters && (
                    <motion.div
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="mt-2 p-4 bg-card rounded-[var(--radius-panel)] shadow-card-ui border border-border"
                    >
                        <div className="grid grid-cols-2 gap-4">
                            <div className="space-y-1.5">
                                <label className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal px-1">Categoria</label>
                                <NativeSelect
                                    value={categoryFilter}
                                    onChange={(e) => { setCategoryFilter(e.target.value); setSelectedIndex(0); }}
                                    className="w-full bg-muted border border-border rounded-[var(--radius-panel)] px-3 py-2.5 text-foreground focus:border-primary outline-none cursor-pointer hover:border-border/80 transition-colors ds-type-control"
                                >
                                    {categories.map(cat => (
                                        <option key={cat} value={cat}>{cat === 'all' ? 'Todas as Categorias' : cat}</option>
                                    ))}
                                </NativeSelect>
                            </div>
                            <div className="space-y-1.5">
                                <label className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal px-1">Fabricante</label>
                                <NativeSelect
                                    value={brandFilter}
                                    onChange={(e) => { setBrandFilter(e.target.value); setSelectedIndex(0); }}
                                    className="w-full bg-muted border border-border rounded-[var(--radius-panel)] px-3 py-2.5 text-foreground focus:border-primary outline-none cursor-pointer hover:border-border/80 transition-colors ds-type-control"
                                >
                                    {brands.map(brand => (
                                        <option key={brand} value={brand}>{brand === 'all' ? 'Todos os Fabricantes' : brand}</option>
                                    ))}
                                </NativeSelect>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {showDropdown && (debouncedSearch.trim() || categoryFilter !== 'all' || brandFilter !== 'all') && (
                <div className="absolute z-[100] w-full mt-2 bg-card rounded-[var(--radius-panel)] shadow-[0_20px_50px_rgba(0,0,0,0.5)] border border-border overflow-hidden animate-in fade-in zoom-in-95 duration-200">
                    {error ? (
                        <div className="px-8 py-10 text-center">
                            <div className="h-16 w-16 bg-destructive/10 rounded-[var(--radius-panel)] flex items-center justify-center mx-auto mb-4 border border-destructive/20">
                                <AlertCircle className="h-8 w-8 text-destructive-readable" />
                            </div>
                            <h4 className="text-section-title font-semibold text-foreground mb-1">Erro ao carregar catálogo</h4>
                            <p className="text-metadata-ui text-destructive-readable font-bold mb-2">{error}</p>
                            <button type="button" className="text-body-ui text-primary focus-ring" onClick={retry}>Tentar novamente</button>
                        </div>
                    ) : loading ? (
                        // Show loading skeleton while products are being fetched from Supabase
                        <div className="px-8 py-10 text-center">
                            <Loader2 className="h-8 w-8 text-primary animate-spin mx-auto mb-4" />
                            <p className="text-body-ui font-semibold text-foreground mb-1">Carregando catálogo...</p>
                            <p className="text-metadata-ui text-muted-foreground font-bold">Aguarde um instante</p>
                        </div>
                    ) : filteredProducts.length > 0 ? (
                        <div className="flex flex-col max-h-[450px]">
                            <div className="px-5 py-3 border-b border-border bg-muted/30 flex items-center justify-between">
                                <p className="text-metadata-ui font-semibold text-muted-foreground ds-case-default tracking-normal">
                                    {filteredProducts.length} de {matchingProducts.length} produtos encontrados
                                </p>
                                <div className="flex items-center gap-1.5 text-metadata-ui text-muted-foreground font-bold">
                                    <Database className="h-3 w-3" />
                                    <span>Catálogo do CRM</span>
                                </div>
                            </div>

                            <p className="px-5 py-2 text-metadata-ui text-muted-foreground border-b border-border">Disponibilidade e prazo: confirme com o distribuidor.</p>
                            <ul className="overflow-y-auto">
                                {filteredProducts.map((product, index) => {
                                    // Resolve icon string to component, or default to Package
                                    const Icon = (product.icon && iconMap[product.icon]) ? iconMap[product.icon] : Package;
                                    const isSelected = index === activeIndex;

                                    return (
                                        <li key={product.id}>
                                            <button
                                                type="button"
                                                onClick={() => handleSelect(product)}
                                                onMouseEnter={() => setSelectedIndex(index)}
                                                className={`w-full text-left px-5 py-4 flex items-center gap-4 transition-all border-b border-border last:border-none ${isSelected ? 'bg-primary/10' : 'hover:bg-muted/50'}`}
                                            >
                                                <div className={`h-12 w-12 rounded-[var(--radius-panel)] flex items-center justify-center shrink-0 shadow-inner group ${isSelected ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}>
                                                    <Icon className="h-6 w-6" />
                                                </div>

                                                <div className="flex-1 min-w-0">
                                                    <div className="flex justify-between items-start mb-1">
                                                        <div>
                                                            <p className="text-body-ui font-semibold text-foreground leading-normal mb-1.5 truncate">
                                                                {highlightMatch(product.name, debouncedSearch)}
                                                            </p>
                                                            <div className="flex items-center gap-2">
                                                                <span className="text-metadata-ui text-muted-foreground font-mono tracking-normal">{product.sku}</span>
                                                                <span className="w-1 h-1 rounded-full bg-border" />
                                                                <span className="text-metadata-ui text-primary font-semibold ds-case-default tracking-normal">{product.brand}</span>
                                                            </div>
                                                        </div>

                                                    </div>
                                                </div>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    ) : (
                        <div className="px-8 py-16 text-center">
                            <div className="h-16 w-16 bg-muted/50 rounded-[var(--radius-panel)] flex items-center justify-center mx-auto mb-4 border border-border">
                                <Search className="h-8 w-8 text-muted-foreground" />
                            </div>
                            <h4 className="text-section-title font-semibold text-foreground mb-1">Sem resultados</h4>
                            <p className="text-metadata-ui text-muted-foreground font-bold mb-6">Tente ajustar seus termos de busca ou filtros.</p>
                            {hasActiveFilters && (
                                <button
                                    type="button"
                                    onClick={handleClearSearch}
                                    className="px-6 py-3 bg-primary/10 text-primary hover:bg-primary/20 rounded-[var(--radius-panel)] text-metadata-ui font-semibold ds-case-default tracking-normal transition-all"
                                >
                                    Limpar todos os filtros
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};
