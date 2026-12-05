'use client';

import React from 'react';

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
