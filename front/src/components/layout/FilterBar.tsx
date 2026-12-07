'use client';

import React from 'react';
import { Search } from 'lucide-react';
import { ThemeInput, ThemeSelect } from '@/components/ui/theme/ThemeComponents';
import { SelectTrigger } from '@/components/ui/select';

interface FilterBarProps {
    children: React.ReactNode;
    density?: 'standard' | 'directory';
}

export function FilterBar({ children, density = 'standard' }: FilterBarProps) {
    return (
        <section aria-label="Filtros" data-slot="crm-filter-bar" data-density={density} className="flex min-w-0 flex-col gap-[var(--ds-filter-gap)] rounded-[var(--radius-panel)] border border-border bg-card p-[var(--ds-filter-padding)] md:flex-row md:flex-wrap md:items-center">
            {children}
        </section>
    );
}

/** Feature routes own values and predicates; the Design System owns geometry. */
export function FilterSearch(props: Omit<React.ComponentProps<typeof ThemeInput>, 'className' | 'fullWidth'>) {
    return (
        <div data-slot="filter-search" className="ds-directory-search relative group">
            <Search aria-hidden="true" className="ds-filter-search-icon absolute top-1/2 -translate-y-1/2 size-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
            <ThemeInput {...props} />
        </div>
    );
}

/** Single-control layout avoids stretching one status selector across the page. */
export function FilterControls({ children, layout = 'group' }: { children: React.ReactNode; layout?: 'group' | 'single' }) {
    return <div data-slot="filter-controls" data-filter-layout={layout} className="ds-directory-filter-controls">{children}</div>;
}

export function FilterSelect(props: Omit<React.ComponentProps<typeof ThemeSelect>, 'className' | 'fullWidth'>) {
    return <ThemeSelect {...props} data-filter-control="native" />;
}

/** Retain existing Radix keyboard/popover behavior where already used. */
export function FilterSelectTrigger(props: Omit<React.ComponentProps<typeof SelectTrigger>, 'className' | 'size'>) {
    return <SelectTrigger {...props} data-filter-control="radix" className="w-full" />;
}
